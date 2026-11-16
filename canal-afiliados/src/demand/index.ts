// Etapa 1 — "As pessoas já demonstraram que querem assistir isso?"
// Para cada categoria, roda as buscas no formato do canal e mede:
// vídeos acima da média, múltiplos canais recebendo views, canal pequeno com
// vídeo grande, recorrência recente, oferta recente (vácuo de conteúdo) e
// concentração num único canal.
import { channelSubs, searchVideos } from "./youtube.js";
import { writeJson } from "../lib/project.js";
import type { DemandCategory, DemandVideo } from "../types.js";

const QUERY_TEMPLATES = ["qual {x} comprar", "melhores {x} 2026", "top 5 {x}"];

const STOP = new Set(["de", "da", "do", "para", "com", "sem"]);
const PT = /\b(qual|melhor(es)?|comprar|barat[oa]|vale|pena|para|com|não|nao|você|voce|custo|benef[ií]cio|top \d+ .*[ãçõéê])\b|[ãõç]/i;
const EN = /\b(best|the|cheap|awesome|review(ed)?|buy|worth|you|which)\b/i;
const isPortuguese = (t: string) => PT.test(t) || !EN.test(t);

const median = (a: number[]) => {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.floor(s.length / 2)];
};

export async function analyzeCategory(category: string): Promise<DemandCategory> {
  const queries = QUERY_TEMPLATES.map((t) => t.replace("{x}", category));
  const byId = new Map<string, DemandVideo>();
  for (const q of queries) for (const v of await searchVideos(q)) byId.set(v.videoId, v);

  // só vídeos da categoria (todas as palavras) e em português
  const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const words = norm(category).split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w));
  const videos = [...byId.values()].filter((v) => {
    const t = norm(v.title);
    return words.every((w) => t.includes(w.slice(0, 5))) && isPortuguese(v.title);
  });

  // inscritos só para os vídeos relevantes (economiza requisições)
  for (const v of videos.filter((v) => v.views > 20_000 && v.channelId)) {
    v.channelSubs = await channelSubs(v.channelId!);
    if (v.channelSubs) v.viewsPerSub = +(v.views / v.channelSubs).toFixed(2);
  }

  const big = videos.filter((v) => v.views > 50_000);
  const metrics = {
    totalViews: videos.reduce((s, v) => s + v.views, 0),
    medianViews: median(videos.map((v) => v.views)),
    channelsOver50k: new Set(big.map((v) => v.channel)).size,
    smallChannelHits: videos.filter((v) => v.views > 100_000 && (v.channelSubs ?? Infinity) < 50_000).length,
    recentHits: big.filter((v) => (v.ageMonths ?? 99) <= 12).length,
    freshSupply: videos.filter((v) => (v.ageMonths ?? 99) <= 6).length,
    // fatia das views do maior canal — alto = interesse depende de um só criador
    topChannelShare: 0,
    score: 0,
  };
  const perChannel = new Map<string, number>();
  for (const v of videos) perChannel.set(v.channel, (perChannel.get(v.channel) ?? 0) + v.views);
  metrics.topChannelShare = +(Math.max(0, ...perChannel.values()) / (metrics.totalViews || 1)).toFixed(2);
  // demanda comprovada e distribuída, com bônus para vácuo (pouca oferta recente)
  metrics.score = Math.round(
    Math.log10(1 + metrics.medianViews) * 10 +
      metrics.channelsOver50k * 6 +
      metrics.smallChannelHits * 8 +
      metrics.recentHits * 4 -
      Math.max(0, metrics.freshSupply - 6) * 2 -
      Math.max(0, metrics.topChannelShare - 0.4) * 40,
  );
  videos.sort((a, b) => b.views - a.views);
  return { category, queries, videos, metrics };
}

export async function runDemand(slug: string, categories: string[]) {
  const results: DemandCategory[] = [];
  for (const c of categories) {
    process.stdout.write(`… ${c}\n`);
    try {
      results.push(await analyzeCategory(c));
    } catch (e) {
      console.warn(`  ! ${c}: ${(e as Error).message}`);
    }
  }
  results.sort((a, b) => b.metrics.score - a.metrics.score);
  writeJson(slug, "demand.json", results);
  console.table(
    results.map((r) => ({
      categoria: r.category,
      score: r.metrics.score,
      mediana: r.metrics.medianViews,
      "canais>50k": r.metrics.channelsOver50k,
      "peq.c/hit": r.metrics.smallChannelHits,
      "hits<12m": r.metrics.recentHits,
      "oferta<6m": r.metrics.freshSupply,
      "1 canal%": Math.round(r.metrics.topChannelShare * 100),
      top: `${r.videos[0]?.views ?? 0} · ${r.videos[0]?.channel ?? ""}`,
    })),
  );
}
