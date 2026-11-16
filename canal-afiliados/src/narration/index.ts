// Etapa 5 — narração: normaliza o áudio, transcreve com timestamps por palavra,
// remove retakes ("de novo") e alinha cada segmento do script.json ao áudio
// (alinhamento global por programação dinâmica).
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { PYTHON, ROOT, projectPath, readJson, writeJson } from "../lib/project.js";
import { ScriptFile, type AlignedSegment, type AlignmentFile } from "../types.js";

const norm = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter(Boolean);

/** −14 LUFS (padrão YouTube) e pausas longas encurtadas para 0,3 s */
export function cleanAudio(input: string, output: string) {
  fs.mkdirSync(path.dirname(output), { recursive: true });
  execFileSync("ffmpeg", [
    "-y", "-loglevel", "error", "-i", input,
    "-af", "highpass=f=70,silenceremove=stop_periods=-1:stop_duration=0.5:stop_threshold=-45dB:stop_silence=0.3,loudnorm=I=-14:TP=-1.5:LRA=11",
    "-ar", "48000", "-ac", "1", output,
  ]);
}

/**
 * Alinha tokens do roteiro (ref) com os da transcrição (hyp) minimizando edições.
 * Devolve, para cada token do roteiro, o índice da palavra transcrita casada (ou -1).
 */
export function alignTokens(ref: string[], hyp: string[]): number[] {
  const n = ref.length, m = hyp.length;
  const W = m + 1;
  const cost = new Uint32Array((n + 1) * W);
  const back = new Uint8Array((n + 1) * W); // 0=diag 1=up(ref sem par) 2=left(hyp extra)
  for (let i = 1; i <= n; i++) (cost[i * W] = i), (back[i * W] = 1);
  for (let j = 1; j <= m; j++) (cost[j] = j), (back[j] = 2);
  const sim = (a: string, b: string) => a === b || (a.length > 3 && b.length > 3 && (a.startsWith(b.slice(0, 4)) || b.startsWith(a.slice(0, 4))));
  for (let i = 1; i <= n; i++)
    for (let j = 1; j <= m; j++) {
      const d = cost[(i - 1) * W + j - 1] + (sim(ref[i - 1], hyp[j - 1]) ? 0 : 2);
      const u = cost[(i - 1) * W + j] + 1;
      const l = cost[i * W + j - 1] + 1;
      const best = Math.min(d, u, l);
      cost[i * W + j] = best;
      back[i * W + j] = best === d ? 0 : best === u ? 1 : 2;
    }
  const map = new Array<number>(n).fill(-1);
  let i = n, j = m;
  while (i > 0 || j > 0) {
    const b = back[i * W + j];
    if (i > 0 && j > 0 && b === 0) {
      if (sim(ref[i - 1], hyp[j - 1])) map[i - 1] = j - 1;
      i--, j--;
    } else if (i > 0 && (b === 1 || j === 0)) i--;
    else j--;
  }
  return map;
}

export function alignSegments(script: ScriptFile, words: { w: string; start: number; end: number }[], duration: number): AlignedSegment[] {
  // tokens da transcrição, mantendo o índice da palavra original
  const hyp: string[] = [], hypWord: number[] = [];
  words.forEach((w, k) => norm(w.w).forEach((t) => (hyp.push(t), hypWord.push(k))));
  const ref: string[] = [], refSeg: number[] = [];
  script.segments.forEach((s, k) => norm(s.text).forEach((t) => (ref.push(t), refSeg.push(k))));
  const map = alignTokens(ref, hyp);

  const raw = script.segments.map((s, k) => {
    const idx = ref.map((_, r) => r).filter((r) => refSeg[r] === k);
    const hits = idx.map((r) => map[r]).filter((h) => h >= 0).map((h) => hypWord[h]);
    return {
      id: s.id,
      start: hits.length ? words[hits[0]].start : NaN,
      end: hits.length ? words[hits.at(-1)!].end : NaN,
      confidence: idx.length ? +(hits.length / idx.length).toFixed(2) : 0,
    };
  });
  // segmentos não encontrados: interpola entre os vizinhos
  for (let k = 0; k < raw.length; k++) {
    if (Number.isNaN(raw[k].start)) {
      const prevEnd = k > 0 ? raw[k - 1].end : 0;
      const next = raw.slice(k + 1).find((r) => !Number.isNaN(r.start));
      raw[k].start = prevEnd;
      raw[k].end = next ? next.start : duration;
    }
  }
  // corte no meio da pausa entre segmentos: sem buracos nem sobreposição
  return raw.map((r, k) => {
    const start = k === 0 ? 0 : +((raw[k - 1].end + r.start) / 2).toFixed(3);
    const end = k === raw.length - 1 ? duration : +((r.end + raw[k + 1].start) / 2).toFixed(3);
    return { ...r, start, end: Math.max(end, start + 0.1) };
  });
}

type W = { w: string; start: number; end: number };

/**
 * Retakes: quando o narrador erra, diz "de novo" e repete a frase.
 * Para cada "de novo", procura (nas ~40 palavras anteriores) onde começam as
 * mesmas 3 palavras ditas logo depois dele — esse é o início da tentativa
 * errada — e corta do início dela até o fim do "de novo".
 * Sem correspondência, corta só o "de novo".
 */
export function findRetakes(words: W[]): { from: number; to: number; removed: string }[] {
  const tok = words.map((w) => norm(w.w).join(" "));
  const cuts: { from: number; to: number; removed: string }[] = [];
  const gapMid = (a: number) => (a <= 0 ? Math.max(0, words[0].start - 0.05) : (words[a - 1].end + words[a].start) / 2);
  for (let k = 0; k < words.length - 1; k++) {
    if (!(tok[k] === "de" && tok[k + 1] === "novo")) continue;
    const after = tok.slice(k + 2, k + 5);
    let j = -1;
    if (after.length === 3)
      for (let i = k - 3; i >= Math.max(0, k - 40); i--)
        if (tok[i] === after[0] && tok[i + 1] === after[1] && tok[i + 2] === after[2]) { j = i; break; }
    const first = j >= 0 ? j : k;
    const to = k + 2 < words.length ? (words[k + 1].end + words[k + 2].start) / 2 : words[k + 1].end + 0.05;
    cuts.push({ from: +gapMid(first).toFixed(3), to: +to.toFixed(3), removed: words.slice(first, k + 2).map((w) => w.w).join(" ") });
  }
  return cuts;
}

/** remove os trechos do áudio e reposiciona as palavras restantes no tempo */
function applyCuts(wav: string, words: W[], duration: number, cuts: { from: number; to: number }[]) {
  const keep: [number, number][] = [];
  let t = 0;
  for (const c of cuts) { if (c.from > t) keep.push([t, c.from]); t = Math.max(t, c.to); }
  if (t < duration) keep.push([t, duration]);
  const expr = keep.map(([a, b]) => `between(t,${a},${b})`).join("+");
  const tmp = wav.replace(/\.wav$/, ".cut.wav");
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", wav, "-af", `aselect='${expr}',asetpts=N/SR/TB`, tmp]);
  fs.renameSync(tmp, wav);
  const shift = (x: number) => {
    let removed = 0;
    for (const c of cuts) if (x >= c.to) removed += c.to - c.from;
    return +(x - removed).toFixed(3);
  };
  const kept = words.filter((w) => !cuts.some((c) => w.start >= c.from && w.end <= c.to + 0.001));
  const newDuration = +keep.reduce((s, [a, b]) => s + b - a, 0).toFixed(3);
  return { words: kept.map((w) => ({ ...w, start: shift(w.start), end: shift(w.end) })), duration: newDuration };
}

export async function runNarration(slug: string, input: string, model = "small") {
  if (!input) throw new Error("informe o arquivo de áudio: npm run stage -- narration <slug> <audio>");
  const script = readJson(slug, "script.json", ScriptFile);
  const wav = projectPath(slug, "audio", "narration.wav");
  console.log("… normalizando áudio");
  cleanAudio(path.resolve(input), wav);
  console.log(`… transcrevendo (whisper ${model})`);
  const tjson = projectPath(slug, "audio", "transcript.json");
  execFileSync(PYTHON, [path.join(ROOT, "tools", "transcribe.py"), wav, tjson, model], { stdio: "inherit" });
  let t: { words: W[]; duration: number } = JSON.parse(fs.readFileSync(tjson, "utf8"));

  const cuts = findRetakes(t.words);
  if (cuts.length) {
    if (script.segments.some((s) => norm(s.text).join(" ").includes("de novo")))
      console.warn("⚠ o roteiro contém a expressão “de novo”: confira se nenhum corte removeu fala do roteiro");
    t = applyCuts(wav, t.words, t.duration, cuts);
    console.log(`✂ ${cuts.length} retake(s) removido(s):`);
    cuts.forEach((c) => console.log(`   ${c.from.toFixed(2)}–${c.to.toFixed(2)}s  “${c.removed}”`));
    fs.writeFileSync(projectPath(slug, "audio", "retakes.json"), JSON.stringify(cuts, null, 2));
  }
  const segments = alignSegments(script, t.words, t.duration);
  const out: AlignmentFile = { audio: "audio/narration.wav", duration: t.duration, words: t.words, segments };
  writeJson(slug, "alignment.json", out);
  const mm = (x: number) => `${Math.floor(x / 60)}:${String(Math.round(x % 60)).padStart(2, "0")}`;
  if (t.duration < 8 * 60 || t.duration > 14 * 60)
    console.warn(`✖ narração final com ${mm(t.duration)}: fora da regra de 8:00 a 14:00 do canal`);
  else console.log(`✔ duração ${mm(t.duration)} dentro da regra (8:00–14:00)`);
  const low = segments.filter((s) => s.confidence < 0.6);
  console.table(segments.map((s) => ({ id: s.id, início: s.start.toFixed(2), fim: s.end.toFixed(2), conf: s.confidence })));
  if (low.length) console.warn(`⚠ baixa confiança em: ${low.map((s) => s.id).join(", ")} — confira esses cortes`);
}
