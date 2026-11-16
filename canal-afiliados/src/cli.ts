import "dotenv/config";
import { runDemand } from "./demand/index.js";
import { runProducts } from "./products/index.js";
import { buildMeta, runScript } from "./script/index.js";
import { runAssets } from "./assets/index.js";
import { runNarration } from "./narration/index.js";
import { runTimeline } from "./timeline/build.js";
import { runHyperframes } from "./timeline/hyperframes.js";
import { readJson, writeJson } from "./lib/project.js";
import { ProductsFile, ScriptFile, Timeline } from "./types.js";

const [stage, slug, ...rest] = process.argv.slice(2);

const usage = `uso: npm run stage -- <etapa> <slug> [args]
  demand    <slug> "categoria 1" "categoria 2" ...   → demand.json
  products  <slug> [--shopee "palavra-chave"]       → valida products.json (ou candidates.json via Shopee)
  script    <slug> [--teste]                        → valida script.json (8 a 14 min), gera script.md + meta.json
  assets    <slug>                                  → assets/ + assets/manifest.json
  narration <slug> <audio> [modelo-whisper]          → audio/narration.wav + alignment.json (corta "de novo")
  timeline  <slug>                                  → timeline.json + hyperframes/ + meta.json com capítulos`;

const stages: Record<string, () => Promise<unknown>> = {
  demand: () => runDemand(slug, rest),
  products: () => runProducts(slug, rest),
  script: () => runScript(slug, { ignoreDuration: rest.includes("--teste") }),
  assets: () => runAssets(slug),
  narration: () => runNarration(slug, rest[0], rest[1]),
  timeline: async () => {
    runTimeline(slug);
    await runHyperframes(slug);
    const tl = readJson(slug, "timeline.json", Timeline);
    writeJson(slug, "meta.json", buildMeta(readJson(slug, "script.json", ScriptFile), readJson(slug, "products.json", ProductsFile), tl.chapters));
  },
};

if (!stage || !slug || !stages[stage]) {
  console.log(usage);
  process.exit(1);
}
await stages[stage]();
