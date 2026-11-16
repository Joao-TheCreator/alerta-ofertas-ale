// Etapa 3 — roteiro. O texto é escrito pelo Claude em script.json seguindo o
// template do canal; esta etapa valida a estrutura e gera script.md (para narrar)
// e meta.json (título, descrição com links e aviso de afiliado).
import fs from "node:fs";
import { projectPath, readJson, writeJson } from "../lib/project.js";
import { ProductsFile, ScriptFile, type Segment } from "../types.js";

const WPS = 140 / 60; // ritmo do roteiro de referência (~140 palavras/min)
// Regra do canal: todo vídeo tem entre 8 e 14 minutos (≈ 1.120 a 1.960 palavras).
export const MIN_SECONDS = 8 * 60;
export const MAX_SECONDS = 14 * 60;
const ITEM_BLOCKS = ["a", "b", "c", "d", "e", "f", "g", "h"] as const;
const words = (s: string) => s.split(/\s+/).filter(Boolean).length;
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
export const estimateSeconds = (script: ScriptFile) => script.segments.reduce((a, s) => a + words(s.text), 0) / WPS;

export function validateScript(script: ScriptFile, products: ProductsFile) {
  const errors: string[] = [];
  const ids = script.segments.map((s) => s.id);
  if (ids[0] !== "hook") errors.push("primeiro segmento deve ser 'hook'");
  if (ids.at(-1) !== "outro") errors.push("último segmento deve ser 'outro'");
  if (!ids.includes("summary")) errors.push("falta 'summary'");
  if (new Set(ids).size !== ids.length) errors.push("ids duplicados");

  // ordem 5 → 1, cada item com a..h
  const expected = [5, 4, 3, 2, 1].flatMap((r) => ITEM_BLOCKS.map((b) => `${r}${b}`));
  const itemIds = ids.filter((id) => /^\d[a-h]$/.test(id));
  if (itemIds.join() !== expected.join()) errors.push(`blocos de item fora do padrão 5a..5h → 1a..1h`);

  const byRank = new Map(products.products.map((p) => [p.rank, p]));
  for (const s of script.segments) {
    if (s.rank != null) {
      const p = byRank.get(s.rank);
      if (s.productId !== p?.id) errors.push(`${s.id}: productId ${s.productId} ≠ produto do rank ${s.rank} (${p?.id})`);
      if (s.kind === "f" && !p?.sales && /\d/.test(s.text)) errors.push(`${s.id}: cita número sem fonte em products.json`);
    }
    if (/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(s.text)) errors.push(`${s.id}: emoji no texto de narração`);
  }
  const est = estimateSeconds(script);
  if (est < MIN_SECONDS || est > MAX_SECONDS)
    errors.push(`duração estimada ${mmss(est)} fora da regra de 8:00 a 14:00 (${Math.round(MIN_SECONDS * WPS)} a ${Math.round(MAX_SECONDS * WPS)} palavras; hoje ${script.segments.reduce((a, s) => a + words(s.text), 0)})`);
  // CTAs (bloco h) não podem repetir
  const ctas = script.segments.filter((s) => s.kind === "h").map((s) => s.text.toLowerCase());
  if (new Set(ctas).size !== ctas.length) errors.push("CTAs repetidos");
  return errors;
}

function renderMarkdown(script: ScriptFile) {
  let t = 0;
  const lines = [`# ${script.title}`, "", "> Leia em tom de conversa, ~140 palavras/min. Faça uma pausa curta em cada marcador — os marcadores viram cortes na edição. Errou? Diga \"de novo\" e repita a frase inteira: a pipeline corta o erro sozinha.", ""];
  let lastRank: number | null | undefined;
  for (const s of script.segments) {
    if (s.rank !== lastRank) {
      lines.push("", s.rank ? `## #${s.rank}` : `## ${s.id === "hook" ? "Abertura" : s.id === "summary" ? "Resumo" : "Encerramento"}`);
      lastRank = s.rank;
    }
    lines.push(`**[#${s.id}]** _(${mmss(t)})_ ${s.text}`, "");
    t += words(s.text) / WPS;
  }
  lines.push("", `---`, `Duração estimada: **${mmss(t)}** · ${script.segments.reduce((a, s) => a + words(s.text), 0)} palavras`);
  return lines.join("\n");
}

export function buildMeta(script: ScriptFile, products: ProductsFile, chapters?: { start: number; label: string }[]) {
  const ps = [...products.products].sort((a, b) => b.rank - a.rank);
  const description = [
    `${script.title}`,
    "",
    "🛒 LINKS COM OS MELHORES PREÇOS:",
    ...ps.map((p) => `${p.rank}º ${p.name} → ${p.affiliateUrl || "(link em breve)"}`),
    "",
    ...(chapters?.length ? ["⏱ CAPÍTULOS", ...chapters.map((c) => `${mmss(c.start)} ${c.label}`), ""] : []),
    "Aviso: alguns links acima são de afiliado. Se você comprar por eles, o canal recebe uma pequena comissão, sem custo extra para você. Preços e disponibilidade podem mudar.",
  ].join("\n");
  return {
    title: script.title,
    description,
    thumbnailText: { top: "TOP 5 MELHORES", main: products.category.toUpperCase() },
    tags: [products.category, `melhor ${products.category}`, `qual ${products.category} comprar`, "top 5", "2026"],
  };
}

export async function runScript(slug: string, opts: { ignoreDuration?: boolean } = {}) {
  const products = readJson(slug, "products.json", ProductsFile);
  const script = readJson(slug, "script.json", ScriptFile);
  let errors = validateScript(script, products);
  if (opts.ignoreDuration) errors = errors.filter((e) => !e.startsWith("duração estimada")); // só para projetos de teste
  if (errors.length) {
    errors.forEach((e) => console.error("✖ " + e));
    process.exit(1);
  }
  fs.writeFileSync(projectPath(slug, "script.md"), renderMarkdown(script));
  console.log(`✔ projects/${slug}/script.md`);
  writeJson(slug, "meta.json", buildMeta(script, products));
}

export type { Segment };
