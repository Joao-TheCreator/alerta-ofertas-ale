// Etapa 6b — exporta timeline.json como projeto HyperFrames na direção visual
// "C · Holo Híbrido" (vidro escuro com borda holográfica + peças em relevo) e
// com o pacote de SFX "Cristal" posicionado nos tempos das animações.
//   projects/<slug>/hyperframes/index.html            (hosts + narração + SFX + marca d'água)
//   projects/<slug>/hyperframes/compositions/sNNN.html (uma cena por corte)
//   projects/<slug>/hyperframes/assets/...             (mídia, fundos desfocados, fontes, sfx)
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import sharp from "sharp";
import { ROOT, projectPath, readJson } from "../lib/project.js";
import { AssetManifest, Timeline, type Asset, type Scene } from "../types.js";
import { ensureSfx } from "../sfx/render.js";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const attrJson = (o: unknown) => esc(JSON.stringify(o)).replace(/'/g, "&#39;");
const n3 = (x: number) => +x.toFixed(3);

/* ---------- tokens da direção C ---------- */
const C = {
  text: "#F1F4FA",
  muted: "rgba(220, 226, 240, .72)",
  accent: "#5EF2B4",
  violet: "#9B8CFF",
  onAccent: "#04241A",
  scene: "radial-gradient(circle at 22% 18%, #3A2A70 0, transparent 42%), radial-gradient(circle at 82% 84%, #0E5A49 0, transparent 44%), linear-gradient(170deg, #090B12, #0D1119)",
};

/* ---------- SFX: arquivo, atraso dentro da cena e volume (pico ~16 dB abaixo da voz) ---------- */
type Sfx = { file: "whoosh" | "intro" | "chime" | "rating" | "cta"; at: number; volume: number };
const SFX_VOLUME = { whoosh: 0.2, intro: 0.2, chime: 0.18, rating: 0.2, cta: 0.2 } as const;

type Ctx = { tl: Timeline; asset: (id: string | undefined, blurred?: boolean) => Promise<(Asset & { href: string }) | undefined> };

export async function runHyperframes(slug: string) {
  const tl = readJson(slug, "timeline.json", Timeline);
  const manifest = readJson(slug, "assets/manifest.json", AssetManifest);
  const out = projectPath(slug, "hyperframes");
  fs.rmSync(path.join(out, "compositions"), { recursive: true, force: true });
  for (const d of ["compositions", "assets/fonts", "assets/sfx", "assets/vendor"]) fs.mkdirSync(path.join(out, d), { recursive: true });

  const byId = new Map(manifest.assets.map((a) => [a.id, a]));
  const ctx: Ctx = {
    tl,
    async asset(id, blurred = false) {
      const a = id ? byId.get(id) : undefined;
      if (!a) return undefined;
      if (blurred && a.type === "video") return undefined;
      const name = `${a.id}${blurred ? "-blur.jpg" : path.extname(a.path)}`;
      const dest = path.join(out, "assets", name);
      if (!fs.existsSync(dest)) {
        const src = projectPath(slug, a.path);
        // desfoque feito na mídia: o contrato do HyperFrames proíbe filtro CSS em footage
        if (blurred) await sharp(src).resize(1920, 1080, { fit: "cover" }).blur(30).modulate({ brightness: 0.55, saturation: 1.1 }).jpeg({ quality: 85 }).toFile(dest);
        else fs.copyFileSync(src, dest);
      }
      return { ...a, href: `assets/${name}` };
    },
  };

  // fontes da direção (não vêm no pacote do HyperFrames)
  for (const [pkg, file] of FONT_FILES) fs.copyFileSync(path.join(ROOT, "node_modules", "@fontsource", pkg, "files", file), path.join(out, "assets", "fonts", file));
  fs.copyFileSync(path.join(ROOT, "node_modules", "gsap", "dist", "gsap.min.js"), path.join(out, "assets", "vendor", "gsap.min.js"));
  const sfxDir = await ensureSfx();
  for (const f of fs.readdirSync(sfxDir)) fs.copyFileSync(path.join(sfxDir, f), path.join(out, "assets", "sfx", f));
  fs.copyFileSync(projectPath(slug, tl.audio), path.join(out, "assets", "narration.wav"));

  const hosts: string[] = [];
  const sfx: { start: number; file: string; volume: number; dur: number }[] = [];
  const seenSegment = new Set<string>();
  for (const s of tl.scenes) {
    fs.writeFileSync(path.join(out, "compositions", `${s.id}.html`), await renderScene(s, ctx));
    hosts.push(`      <div id="${s.id}" data-composition-id="${s.id}" data-composition-src="compositions/${s.id}.html" data-start="${s.start}" data-duration="${n3(s.end - s.start)}" data-track-index="1" data-track-kind="graphics" data-width="${tl.width}" data-height="${tl.height}"></div>`);
    const first = !seenSegment.has(s.segmentId);
    seenSegment.add(s.segmentId);
    for (const e of sceneSfx(s, first)) sfx.push({ start: n3(s.start + e.at), file: e.file, volume: e.volume, dur: wavDuration(path.join(sfxDir, `${e.file}.wav`)) });
  }
  fs.writeFileSync(path.join(out, "compositions", "wm.html"), watermark(tl));

  // SFX numa faixa só; uma segunda faixa apenas onde dois se sobrepõem
  const laneEnd = [0, 0];
  const sfxTags = sfx.map((e, i) => {
    const lane = e.start >= laneEnd[0] ? 0 : 1;
    laneEnd[lane] = e.start + e.dur;
    const dur = n3(Math.min(e.dur, tl.duration - e.start));
    return `      <audio id="sfx-${i + 1}" class="clip" src="assets/sfx/${e.file}.wav" data-start="${e.start}" data-duration="${dur}" data-track-index="${4 + lane}" data-volume="${e.volume}"></audio>`;
  }).filter((_, i) => sfx[i].start < tl.duration - 0.2);

  fs.writeFileSync(path.join(out, "index.html"), `<!doctype html>
<html lang="pt-BR" data-composition-variables='${attrJson([{ id: "brand", type: "string", label: "Marca", default: tl.brand.name }])}'>
  <head><meta charset="utf-8" /><script src="assets/vendor/gsap.min.js"></script></head>
  <body>
    <div id="root" data-composition-id="main" data-start="0" data-duration="${tl.duration}" data-width="${tl.width}" data-height="${tl.height}">
      <div id="ground" style="position:absolute; inset:0; background:#090B12"></div>
${hosts.join("\n")}
      <div id="wm" data-composition-id="wm" data-composition-src="compositions/wm.html" data-start="0" data-duration="${tl.duration}" data-track-index="2" data-track-kind="graphics" data-width="${tl.width}" data-height="${tl.height}"></div>
      <audio id="narration" class="clip" src="assets/narration.wav" data-start="0" data-duration="${tl.duration}" data-track-index="3" data-volume="1"></audio>
${sfxTags.join("\n")}
    </div>
    <script>
      window.__timelines = window.__timelines || {};
      window.__timelines["main"] = gsap.timeline({ paused: true });
    </script>
  </body>
</html>
`);
  console.log(`✔ projects/${slug}/hyperframes (${tl.scenes.length} cenas, ${sfxTags.length} sfx)`);
}

/** duração real do WAV (o cabeçalho escrito pelo ffmpeg tem blocos extras, então usamos ffprobe) */
function wavDuration(file: string) {
  const out = execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]).toString();
  const d = n3(parseFloat(out));
  if (!(d > 0)) throw new Error(`duração inválida em ${file}`);
  return d;
}

/** quais sons cada cena dispara (tempos casados com as animações abaixo) */
function sceneSfx(s: Scene, firstOfSegment: boolean): Sfx[] {
  const fx = (file: Sfx["file"], at = 0): Sfx => ({ file, at, volume: SFX_VOLUME[file] });
  switch (s.type) {
    case "intro": return [fx("intro")];
    case "product-hero": return [fx("whoosh")];
    case "spec-callout": return firstOfSegment ? [fx("chime", 0.25)] : []; // sem repetir a cada corte
    case "social-proof": return s.text.rating ? [fx("rating")] : [fx("whoosh")];
    case "price-card": return [fx("whoosh")];
    case "cta": return [fx("cta")];
    case "summary-grid": return firstOfSegment ? [fx("whoosh")] : [];
    default: return [];
  }
}

/* ---------------- estilos ---------------- */

const FONT_FILES: [string, string][] = [
  ["sora", "sora-latin-600-normal.woff2"], ["sora", "sora-latin-700-normal.woff2"], ["sora", "sora-latin-800-normal.woff2"],
  ["manrope", "manrope-latin-500-normal.woff2"], ["manrope", "manrope-latin-600-normal.woff2"],
  ["jetbrains-mono", "jetbrains-mono-latin-500-normal.woff2"], ["jetbrains-mono", "jetbrains-mono-latin-700-normal.woff2"],
];
const fontFaces = FONT_FILES.map(([pkg, f]) => {
  const family = ({ sora: "Sora", manrope: "Manrope", "jetbrains-mono": "JetBrains Mono" } as Record<string, string>)[pkg];
  const weight = f.match(/-(\d{3})-/)![1];
  return `    @font-face { font-family: "${family}"; font-weight: ${weight}; src: url("assets/fonts/${f}") format("woff2"); }`;
}).join("\n");

const baseCss = `
${fontFaces}
    #root { position: absolute; inset: 0; overflow: hidden; background: ${C.scene}; font-family: "Sora", sans-serif; color: ${C.text}; }
    .full { position: absolute; left: 0; top: 0; width: 1920px; height: 1080px; }
    .full > img, .full > video { width: 100%; height: 100%; object-fit: cover; }
    .shade { position: absolute; inset: 0; background: linear-gradient(180deg, rgba(5,7,12,.55) 0%, rgba(5,7,12,0) 28%, rgba(5,7,12,0) 62%, rgba(5,7,12,.6) 100%); }
    .sober { position: absolute; inset: 0; background: rgba(12, 10, 28, .45); }
    .glow { position: absolute; border-radius: 50%; }
    .panel { position: absolute; border: 2px solid transparent; border-radius: 34px;
      background: linear-gradient(rgba(20, 24, 34, .62), rgba(20, 24, 34, .62)) padding-box,
                  linear-gradient(135deg, rgba(126, 240, 200, .75), rgba(155, 140, 255, .55) 45%, rgba(255, 255, 255, .06)) border-box;
      box-shadow: 0 38px 88px rgba(0, 0, 0, .55);
      backdrop-filter: blur(34px) saturate(140%); -webkit-backdrop-filter: blur(34px) saturate(140%); }
    .raised { background: linear-gradient(160deg, #1E2431, #161B25); border-radius: 22px;
      box-shadow: 7px 9px 19px rgba(0, 0, 0, .55), -4px -4px 13px rgba(140, 150, 190, .10), inset 0 1px 0 rgba(255, 255, 255, .07); }
    .inset { background: #12161F; border-radius: 22px; box-shadow: inset 6px 7px 15px rgba(0, 0, 0, .6), inset -4px -4px 12px rgba(140, 150, 190, .08); }
    .accent-fill { background: linear-gradient(135deg, #7DF7C4, #39D79A); color: ${C.onAccent}; box-shadow: 0 10px 42px rgba(80, 240, 175, .38), inset 0 1px 0 rgba(255, 255, 255, .5); }
    .eyebrow { font: 600 28px "JetBrains Mono", monospace; letter-spacing: .14em; text-transform: uppercase; color: ${C.accent}; }
    .mono { font-family: "JetBrains Mono", monospace; font-variant-numeric: tabular-nums; }
    .muted { color: ${C.muted}; }
    .cut { position: absolute; object-fit: contain; filter: drop-shadow(0 40px 50px rgba(0, 0, 0, .6)); }
    .badge { left: 50px; top: 46px; display: flex; align-items: center; gap: 25px; padding: 17px 31px 17px 17px; }
    .badge .num { width: 104px; height: 104px; border-radius: 22px; display: grid; place-items: center; font: 800 62px "Sora", sans-serif; }
    .badge .name { font: 700 48px/1.1 "Sora", sans-serif; }
    .badge .cat { margin-left: 12px; font: 600 28px "Sora", sans-serif; color: ${C.muted}; padding: 8px 17px; }
    .callout { left: 50px; bottom: 62px; display: flex; align-items: center; gap: 19px; padding: 19px 35px 19px 21px; font: 600 37px "Sora", sans-serif; max-width: 1500px; }
    .callout .ico { width: 54px; height: 54px; display: grid; place-items: center; flex: none; }
    .callout .ico svg { width: 30px; height: 30px; }`;

function sceneFile(s: Scene, ctx: Ctx, vars: { id: string; label: string; default: string }[], body: string, script: string, css = "") {
  const decl = vars.map((v) => ({ type: "string", ...v }));
  return `<template>
  <style>${baseCss}${css}
  </style>
  <div id="root" data-composition-id="${s.id}" data-width="${ctx.tl.width}" data-height="${ctx.tl.height}" data-composition-variables='${attrJson(decl)}' data-layout-allow-overflow>
${body}
  </div>
  <script>
    const tl = gsap.timeline({ paused: true });
    const D = ${n3(s.end - s.start)};
${script}
    window.__timelines["${s.id}"] = tl;
  </script>
</template>
`;
}

/* ---------------- peças ---------------- */

const glows = `    <div class="glow" style="left:120px; top:60px; width:620px; height:620px; background: radial-gradient(closest-side, rgba(106, 77, 216, .45), transparent)"></div>
    <div class="glow" style="right:80px; bottom:-120px; width:760px; height:520px; background: radial-gradient(closest-side, rgba(31, 174, 134, .35), transparent)"></div>`;

const media = (s: Scene, a: (Asset & { href: string }) | undefined, idSuffix = "m") => {
  if (!a) return `    <div class="full" id="${s.id}-${idSuffix}"></div>\n${glows}`;
  return a.type === "video"
    ? `    <div class="full" id="${s.id}-${idSuffix}"><video id="${s.id}-${idSuffix}v" class="clip" src="${a.href}" data-start="0" data-duration="${n3(s.end - s.start)}" data-media-start="0" muted playsinline></video></div>`
    : `    <div class="full" id="${s.id}-${idSuffix}"><img src="${a.href}" alt="" /></div>`;
};
const bgOrGlows = (s: Scene, bg: (Asset & { href: string }) | undefined) =>
  bg ? `    <div class="full" id="${s.id}-bg"><img src="${bg.href}" alt="" /></div>\n${glows}` : `    <div class="full" id="${s.id}-bg"></div>\n${glows}`;

const camera = (s: Scene, sel: string) => {
  switch (s.motion) {
    case "kenburns-in": return `    tl.fromTo("${sel}", { scale: 1.02 }, { scale: 1.12, duration: D, ease: "none" }, 0);`;
    case "kenburns-out": return `    tl.fromTo("${sel}", { scale: 1.14 }, { scale: 1.03, duration: D, ease: "none" }, 0);`;
    case "pan-left": return `    tl.fromTo("${sel}", { scale: 1.12, x: 50 }, { scale: 1.12, x: -50, duration: D, ease: "none" }, 0);`;
    case "pan-right": return `    tl.fromTo("${sel}", { scale: 1.12, x: -50 }, { scale: 1.12, x: 50, duration: D, ease: "none" }, 0);`;
    default: return "";
  }
};
const bgDrift = (s: Scene) => `    tl.fromTo("#${s.id}-bg", { scale: 1.1, x: 30 }, { scale: 1.0, x: -30, duration: D, ease: "none" }, 0);`;

/** entrada padrão de painel: sobe e desfoca → nítido (curva expo, chega devagar) */
const rise = (sel: string, at: number, dist = 30) =>
  `    tl.fromTo("${sel}", { opacity: 0, y: ${dist}, filter: "blur(12px)" }, { opacity: 1, y: 0, filter: "blur(0px)", duration: 0.7, ease: "expo.out" }, ${at});`;
const floatIn = (sel: string, at = 0) =>
  `    tl.fromTo("${sel}", { opacity: 0, y: 58, scale: 0.92, rotation: -4 }, { opacity: 1, y: 0, scale: 1, rotation: -2, duration: 0.9, ease: "expo.out" }, ${at});\n` +
  `    tl.to("${sel}", { y: -22, rotation: 1.5, duration: Math.max(0.1, D - ${at} - 0.9), ease: "sine.inOut" }, ${at} + 0.9);`;

const badge = (s: Scene) => s.text.rank
  ? `    <div class="panel badge" id="${s.id}-badge"><div class="num accent-fill" data-var-text="rank">${esc(s.text.rank)}</div><div><div class="eyebrow" data-var-text="pos">${esc(s.text.pos ?? "")}</div><div class="name" data-var-text="name">${esc(s.text.name ?? "")}</div></div>${s.text.cat ? `<div class="cat inset" data-var-text="cat">${esc(s.text.cat)}</div>` : ""}</div>`
  : "";
const badgeIn = (s: Scene) => (s.text.rank ? rise(`#${s.id}-badge`, 0.05, 20) : "");
const icon = `<svg viewBox="0 0 24 24" fill="none" stroke="${C.accent}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>`;
const arrow = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" style="width:44px; height:44px"><path d="M5 12h14M13 6l6 6-6 6"/></svg>`;
const textVars = (s: Scene, keys: string[]) => keys.filter((k) => s.text[k] != null && s.text[k] !== "").map((k) => ({ id: k, label: k, default: s.text[k] }));
const cutImg = (s: Scene, a: (Asset & { href: string }) | undefined, box: { left: number; top: number; w: number; h: number }) =>
  a ? `    <div id="${s.id}-cw" style="position:absolute; left:${box.left}px; top:${box.top}px; width:${box.w}px; height:${box.h}px"><img class="cut" src="${a.href}" alt="" style="left:0; top:0; width:${box.w}px; height:${box.h}px" /></div>` : "";
const pedestal = (s: Scene, cx: number, cy: number, w: number) =>
  `    <div id="${s.id}-ped" style="position:absolute; left:${cx - w / 2}px; top:${cy}px; width:${w}px; height:${Math.round(w / 5)}px; border-radius:50%; background: radial-gradient(closest-side, rgba(94, 242, 180, .42), rgba(155, 140, 255, .16) 60%, transparent)"></div>`;

/* ---------------- cenas ---------------- */

async function renderScene(s: Scene, ctx: Ctx): Promise<string> {
  switch (s.type) {
    case "broll-rank":
    case "spec-callout": {
      const a = await ctx.asset(s.assetIds[0]);
      const body = [media(s, a), `    <div class="shade"></div>`, s.mood === "sober" ? `    <div class="sober"></div>` : "", badge(s),
        s.text.callout ? `    <div class="panel callout" id="${s.id}-callout"><div class="ico raised">${icon}</div><span data-var-text="callout">${esc(s.text.callout)}</span></div>` : ""].join("\n");
      const js = [camera(s, `#${s.id}-m`), badgeIn(s),
        s.text.callout ? rise(`#${s.id}-callout`, 0.25) + `\n    tl.to("#${s.id}-callout", { opacity: 0, filter: "blur(8px)", duration: 0.18, ease: "power3.in" }, Math.max(0.95, D - 0.22));` : ""].join("\n");
      return sceneFile(s, ctx, textVars(s, ["rank", "pos", "name", "cat", "callout"]), body, js);
    }

    case "product-hero": {
      const [cut, bg] = [await ctx.asset(s.assetIds[0]), await ctx.asset(s.assetIds[1], true)];
      const body = [
        bgOrGlows(s, bg),
        `    <div id="${s.id}-ring" style="position:absolute; left:1000px; top:110px; width:560px; height:560px; border-radius:50%; border:5px solid ${C.accent}; opacity:.32; box-shadow: 0 0 60px ${C.accent} inset"></div>`,
        pedestal(s, 1290, 840, 640),
        cutImg(s, cut, { left: 990, top: 150, w: 600, h: 700 }),
        `    <div class="panel" id="${s.id}-plate" style="left:115px; top:300px; padding:42px 54px; display:grid; gap:14px; max-width:820px">`,
        `      <span class="eyebrow" data-var-text="pos">${esc(s.text.pos ?? "")}</span>`,
        `      <div style="font: 800 118px/1 'Sora', sans-serif; letter-spacing:-.02em" data-var-text="brand">${esc(s.text.brand ?? "")}</div>`,
        `      <div class="muted" style="font: 500 29px 'Sora', sans-serif" data-var-text="name">${esc(s.text.name ?? "")}${s.text.cat ? ` · ${esc(s.text.cat)}` : ""}</div>`,
        `    </div>`,
      ].join("\n");
      const js = [bgDrift(s), cut ? floatIn(`#${s.id}-cw`) : "",
        `    tl.fromTo("#${s.id}-ring", { opacity: 0, scale: 0.8 }, { opacity: 0.32, scale: 1, duration: 1.0, ease: "expo.out" }, 0.1);`,
        rise(`#${s.id}-plate`, 0.15, 40)].join("\n");
      return sceneFile(s, ctx, textVars(s, ["pos", "brand", "name"]), body, js);
    }

    case "social-proof": {
      const [bg, cut] = [await ctx.asset(s.assetIds[0], true), await ctx.asset(s.assetIds[1])];
      const rating = parseFloat((s.text.rating || "0").replace(",", "."));
      const sales = parseInt(s.text.sales || "0", 10);
      const R = 92, CIRC = n3(2 * Math.PI * R), target = n3(CIRC * (1 - rating / 5));
      const specs = ["spec1", "spec2", "spec3"].filter((k) => s.text[k]);
      const body = [
        bgOrGlows(s, bg),
        pedestal(s, 420, 860, 520),
        cutImg(s, cut, { left: 120, top: 220, w: 600, h: 640 }),
        `    <div class="panel" id="${s.id}-card" style="left:850px; top:205px; width:900px; padding:42px; display:grid; gap:30px">`,
        `      <div style="display:grid; grid-template-columns:auto 1fr; gap:40px; align-items:center">`,
        s.text.rating ? `        <div class="raised" style="width:212px; height:212px; border-radius:50%; position:relative; display:grid; place-items:center">
          <svg width="212" height="212" viewBox="0 0 212 212" style="position:absolute; left:0; top:0; transform: rotate(-90deg)"><circle cx="106" cy="106" r="${R}" fill="none" stroke="#1C2230" stroke-width="14"/><circle id="${s.id}-arc" cx="106" cy="106" r="${R}" fill="none" stroke="${C.accent}" stroke-width="14" stroke-linecap="round" stroke-dasharray="${CIRC}" stroke-dashoffset="${target}"/></svg>
          <div class="inset" style="width:160px; height:160px; border-radius:50%; display:grid; place-items:center; position:relative">
            <div style="display:grid; justify-items:center; gap:7px; transform: translateY(8px)"><b style="font: 800 64px/.9 'Sora', sans-serif" data-var-text="rating">${esc(s.text.rating)}</b><small class="mono muted" style="font-size:28px; letter-spacing:.1em; line-height:1">DE 5</small></div>
          </div>
        </div>` : "",
        sales ? `        <div><b class="mono" id="${s.id}-sales" style="display:block; font: 700 76px/1 'JetBrains Mono', monospace">+${sales.toLocaleString("pt-BR")}</b><span class="muted" style="font: 500 30px 'Sora', sans-serif">unidades vendidas</span></div>` : "",
        `      </div>`,
        specs.length ? `      <div style="display:grid; gap:15px">${specs.map((k, i) => `<div class="raised" id="${s.id}-sp${i}" style="display:flex; align-items:center; gap:19px; padding:15px 21px; font: 600 28px 'Sora', sans-serif"><i style="width:13px; height:13px; border-radius:50%; background:${C.accent}; box-shadow:0 0 19px ${C.accent}; flex:none"></i><span data-var-text="${k}">${esc(s.text[k])}</span></div>`).join("")}</div>` : "",
        `    </div>`,
        badge(s),
      ].join("\n");
      const js = [bgDrift(s), cut ? floatIn(`#${s.id}-cw`) : "", rise(`#${s.id}-card`, 0),
        // anel enche de 0,4 a 1,65 s — mesmo tempo do som crescente do SFX "rating"
        s.text.rating ? `    tl.fromTo("#${s.id}-arc", { strokeDashoffset: ${CIRC} }, { strokeDashoffset: ${target}, duration: 1.25, ease: "power3.out" }, 0.4);` : "",
        sales ? `    const cnt = { v: 0 }; const el = document.querySelector("#${s.id}-sales");\n    tl.fromTo(cnt, { v: 0 }, { v: ${sales}, duration: 1.2, ease: "power3.out", onUpdate: () => { el.textContent = "+" + Math.round(cnt.v).toLocaleString("pt-BR"); } }, 0.4);` : "",
        ...specs.map((_, i) => rise(`#${s.id}-sp${i}`, n3(0.5 + i * 0.12), 18)),
        badgeIn(s)].join("\n");
      return sceneFile(s, ctx, textVars(s, ["rank", "pos", "name", "cat", "rating", ...specs]), body, js);
    }

    case "price-card": {
      const [cut, bg] = [await ctx.asset(s.assetIds[0]), await ctx.asset(s.assetIds[1], true)];
      const price = (s.text.price ?? "").replace(/^R\$\s*/, "").split(/\s+a\s+R\$\s*/);
      const body = [
        bgOrGlows(s, bg),
        pedestal(s, 430, 860, 540),
        cutImg(s, cut, { left: 130, top: 210, w: 600, h: 660 }),
        `    <div class="panel" id="${s.id}-card" style="left:860px; top:290px; width:880px; padding:48px 52px; display:grid; gap:28px">`,
        `      <span class="eyebrow">Faixa de preço hoje</span>`,
        `      <div class="mono" style="font: 700 84px/1.05 'JetBrains Mono', monospace; white-space:nowrap">R$ ${esc(price[0] ?? "")}${price[1] ? `<small class="muted" style="font-size:.5em; margin:0 .35em">a</small>${esc(price[1])}` : ""}</div>`,
        `      <div style="display:flex; gap:15px; flex-wrap:wrap">`,
        `        <span class="raised" style="font: 600 28px 'Sora', sans-serif; padding:11px 22px; color:${s.text.stock?.startsWith("Pronta") ? C.accent : C.text}" data-var-text="stock">● ${esc(s.text.stock ?? "")}</span>`,
        s.text.store ? `        <span class="raised" style="font: 600 28px 'Sora', sans-serif; padding:11px 22px" data-var-text="store">${esc(s.text.store)}</span>` : "",
        `      </div>`,
        `    </div>`,
        badge(s),
      ].join("\n");
      const js = [bgDrift(s), cut ? floatIn(`#${s.id}-cw`) : "", rise(`#${s.id}-card`, 0.1, 40), badgeIn(s)].join("\n");
      return sceneFile(s, ctx, textVars(s, ["rank", "pos", "name", "cat", "stock", "store"]), body, js);
    }

    case "cta": {
      const cut = await ctx.asset(s.assetIds[0]);
      const x = cut ? 130 : 560;
      const body = [
        `    <div class="full" id="${s.id}-bg"></div>`, glows,
        cut ? pedestal(s, 1360, 860, 560) : "",
        cutImg(s, cut, { left: 1060, top: 190, w: 600, h: 680 }),
        `    <div class="panel" id="${s.id}-card" style="left:${x}px; top:330px; padding:44px; display:grid; gap:26px; width:800px">`,
        `      <div id="${s.id}-btn" class="accent-fill" style="position:relative; overflow:hidden; display:flex; align-items:center; justify-content:space-between; padding:26px 36px; border-radius:999px; font: 700 50px 'Sora', sans-serif">`,
        `        <span data-var-text="cta">${esc(s.text.cta ?? "")}</span>${arrow}`,
        `        <div id="${s.id}-shine" style="position:absolute; top:0; bottom:0; left:0; width:30%; background: linear-gradient(100deg, transparent, rgba(255,255,255,.6), transparent)"></div>`,
        `      </div>`,
        `      <div class="muted" style="font: 500 31px 'Sora', sans-serif; padding: 0 8px" data-var-text="sub">${esc(s.text.sub ?? "")}</div>`,
        `    </div>`,
        badge(s),
      ].join("\n");
      const js = [`    tl.fromTo("#${s.id}-bg", { scale: 1.0 }, { scale: 1.15, duration: D, ease: "none" }, 0);`,
        cut ? floatIn(`#${s.id}-cw`) : "",
        rise(`#${s.id}-card`, 0, 30),
        // botão entra com o "pop" do SFX (0,1 s) e o brilho passa junto com as faíscas (0,8 s)
        `    tl.fromTo("#${s.id}-btn", { scale: 0.8, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.55, ease: "back.out(1.7)" }, 0.1);`,
        `    tl.fromTo("#${s.id}-shine", { x: -400 }, { x: 1100, duration: 0.9, ease: "power2.inOut" }, 0.8);`,
        badgeIn(s)].join("\n");
      return sceneFile(s, ctx, textVars(s, ["rank", "pos", "name", "cat", "cta", "sub"]), body, js);
    }

    case "intro":
    case "summary-grid": {
      const cuts = await Promise.all(s.assetIds.map((id) => ctx.asset(id)));
      const hl = s.type === "summary-grid" ? +(s.text.highlight ?? 0) : 0;
      const intro = s.type === "intro";
      const top = intro ? 440 : 250, W = 318, gap = 26, left = (1920 - (5 * W + 4 * gap)) / 2;
      const cards = cuts.map((c, i) => {
        const rank = 5 - i;
        return `    <div class="panel" id="${s.id}-p${i}" style="left:${left + i * (W + gap)}px; top:${top}px; width:${W}px; height:${intro ? 520 : 600}px; overflow:hidden">
      ${c ? `<img class="cut" src="${c.href}" alt="" style="left:24px; top:${intro ? 70 : 110}px; width:${W - 48}px; height:${intro ? 380 : 420}px" />` : ""}
      <div class="${hl === rank || intro ? "accent-fill" : "raised"}" style="position:absolute; left:22px; top:22px; width:70px; height:70px; border-radius:18px; display:grid; place-items:center; font: 800 40px 'Sora', sans-serif">${rank}</div>
    </div>`;
      }).join("\n");
      const title = intro
        ? `    <div id="${s.id}-title" style="position:absolute; left:0; top:110px; width:1920px; text-align:center">
      <div class="eyebrow" style="font-size:30px">Top 5 melhores · 2026</div>
      <div style="margin-top:14px; font: 800 132px/1 'Sora', sans-serif; letter-spacing:-.02em; background: linear-gradient(90deg, #7DF7C4, ${C.violet}); -webkit-background-clip: text; background-clip: text; color: transparent" data-var-text="title">${esc(s.text.title ?? "")}</div>
    </div>`
        : `    <div style="position:absolute; left:0; top:110px; width:1920px; text-align:center"><span class="eyebrow" style="font-size:30px">Resumo do ranking</span></div>`;
      const js = [
        ...(intro ? cuts.map((_, i) => rise(`#${s.id}-p${i}`, n3(0.2 + i * 0.08), 60)) : []),
        intro ? `    tl.fromTo("#${s.id}-title", { opacity: 0, scale: 1.08, filter: "blur(14px)" }, { opacity: 1, scale: 1, filter: "blur(0px)", duration: 0.5, ease: "expo.out" }, 0.3);` : "",
        hl ? cuts.map((_, i) => (5 - i === hl
          ? `    tl.fromTo("#${s.id}-p${i}", { scale: 1, y: 0 }, { scale: 1.06, y: -16, duration: 0.5, ease: "expo.out" }, 0);`
          : `    tl.fromTo("#${s.id}-p${i}", { opacity: 1 }, { opacity: 0.35, duration: 0.3, ease: "power2.out" }, 0);`)).join("\n") : "",
      ].join("\n");
      return sceneFile(s, ctx, textVars(s, ["title"]), [`    <div class="full" id="${s.id}-bg"></div>`, glows, title, cards].join("\n"), js);
    }
  }
}

function watermark(tl: Timeline) {
  return `<template>
  <style>
${fontFaces}
    #root { position: absolute; inset: 0; pointer-events: none; }
    #wm-text { position: absolute; right: 50px; top: 46px; font: 700 28px "JetBrains Mono", monospace; letter-spacing: .12em; color: ${C.text}; padding: 10px 20px; border-radius: 999px;
      background: rgba(12, 15, 22, .66); border: 1px solid rgba(126, 240, 200, .35); }
  </style>
  <div id="root" data-composition-id="wm" data-width="${tl.width}" data-height="${tl.height}" data-no-timeline data-composition-variables='${attrJson([{ id: "brand", type: "string", label: "Marca", default: tl.brand.name }])}'>
    <div id="wm-text" data-var-text="brand">${esc(tl.brand.name)}</div>
  </div>
</template>
`;
}
