// Etapa 6a — timeline: transforma roteiro + alinhamento + assets em cenas com
// tempo exato, seguindo o mapeamento bloco → tipo de cena do canal.
import { readJson, writeJson } from "../lib/project.js";
import {
  AlignmentFile, AssetManifest, ProductsFile, ScriptFile,
  type Asset, type Product, type Scene, type Timeline,
} from "../types.js";

export const BRAND = { name: "TOP5 BR", accent: "#5EF2B4" }; // troque pela sua marca
const SHOT = 3.0; // duração-alvo de cada corte (s) — referência corta a cada 2–4 s
const MIN_SHOT = 1.4;

const brl = (n: number) => `R$ ${n.toLocaleString("pt-BR")}`;
const ordinal = (r: number) => `${r}º`;

/** divide [start,end) em n pedaços de ~SHOT segundos */
function chunks(start: number, end: number, target = SHOT): [number, number][] {
  const n = Math.max(1, Math.round((end - start) / target));
  const len = (end - start) / n;
  return Array.from({ length: n }, (_, i) => [+(start + i * len).toFixed(3), +(start + (i + 1) * len).toFixed(3)]);
}

class Pool {
  private i = 0;
  constructor(private items: Asset[]) {}
  next(): Asset | undefined {
    if (!this.items.length) return undefined;
    return this.items[this.i++ % this.items.length];
  }
  get size() { return this.items.length; }
}

export function buildTimeline(products: ProductsFile, script: ScriptFile, align: AlignmentFile, manifest: AssetManifest): Timeline {
  const byRank = new Map(products.products.map((p) => [p.rank, p]));
  const of = (pid: string | null, ...types: Asset["type"][]) =>
    manifest.assets.filter((a) => a.productId === pid && types.includes(a.type));
  // Regra do canal: b-roll sempre com pessoas. Ordem: pessoas com o produto → pessoas da
  // categoria (_geral) → só em último caso fotos do produto (com aviso).
  const humans = (pid: string | null) => manifest.assets.filter((a) => a.productId === pid && a.tags.includes("humano") && a.type !== "cutout");
  const vidFirst = (xs: Asset[]) => [...xs.filter((a) => a.type === "video"), ...xs.filter((a) => a.type === "image")];
  const general = vidFirst(humans(null));
  const noHuman: string[] = [];
  const broll = new Map(products.products.map((p) => {
    const own = vidFirst(humans(p.id));
    const pool = own.length ? [...own, ...general] : general;
    if (!pool.length) noHuman.push(p.id);
    return [p.id, new Pool(pool.length ? pool : [...of(p.id, "image")])];
  }));
  if (noHuman.length) console.warn(`⚠ sem nenhuma cena com pessoas para: ${noHuman.join(", ")} — b-roll caiu para fotos do produto (fora da regra)`);
  const cuts = new Map(products.products.map((p) => [p.id, new Pool(of(p.id, "cutout").length ? of(p.id, "cutout") : of(p.id, "image"))]));
  const bgs = new Map(products.products.map((p) => [p.id, new Pool([...of(p.id, "image").filter((a) => a.tags.includes("humano")), ...of(p.id, "image")])]));

  const scenes: Scene[] = [];
  const motions = ["kenburns-in", "pan-left", "kenburns-out", "pan-right"] as const;
  const push = (s: Omit<Scene, "id" | "motion" | "mood" | "text"> & Partial<Pick<Scene, "motion" | "mood" | "text">>) =>
    scenes.push({ id: `s${String(scenes.length + 1).padStart(3, "0")}`, motion: motions[scenes.length % motions.length], mood: "normal", text: {}, ...s });

  const segTime = new Map(align.segments.map((s) => [s.id, s]));

  for (const seg of script.segments) {
    const t = segTime.get(seg.id);
    if (!t) throw new Error(`segmento ${seg.id} sem alinhamento`);
    const p = seg.rank ? byRank.get(seg.rank)! : null;
    const base = { segmentId: seg.id, rank: seg.rank, productId: seg.productId };
    const badge: Record<string, string> = p ? { rank: String(p.rank), name: p.name, pos: positionLabel(p.rank), cat: cap(products.category) } : {};
    const hero = (start: number, end: number, extra: Record<string, string> = {}) => {
      const cut = cuts.get(p!.id)!.next();
      const bg = bgs.get(p!.id)!.next();
      push({ ...base, type: "product-hero", start, end, assetIds: [cut?.id, bg?.id].filter(Boolean) as string[], motion: "float", text: { ...badge, brand: p!.brand ?? p!.name, ...extra } });
    };
    const brollShots = (start: number, end: number, mood: Scene["mood"], callouts: string[] = []) =>
      chunks(start, end).forEach(([s, e], i) => {
        const a = broll.get(p!.id)!.next();
        const callout = callouts.length ? callouts[i % callouts.length] : undefined;
        push({ ...base, type: callout ? "spec-callout" : "broll-rank", start: s, end: e, assetIds: a ? [a.id] : [], mood, text: callout ? { ...badge, callout } : { ...badge } });
      });

    switch (seg.kind) {
      case "hook": {
        const titleEnd = Math.min(t.start + 4, t.end);
        push({ ...base, type: "intro", start: t.start, end: titleEnd, assetIds: [5, 4, 3, 2, 1].flatMap((r) => cuts.get(byRank.get(r)!.id)!.next()?.id ?? []), motion: "none", text: { top: "TOP 5 MELHORES", title: products.category.toUpperCase() } });
        // montagem rápida com os 5 produtos (5 → 1) no resto da abertura
        const ps = [5, 4, 3, 2, 1].map((r) => byRank.get(r)!);
        const parts = chunks(titleEnd, t.end, Math.max(MIN_SHOT, (t.end - titleEnd) / ps.length));
        parts.forEach(([s, e], i) => {
          const q = ps[i % ps.length];
          push({ ...base, type: "broll-rank", start: s, end: e, productId: q.id, rank: null, assetIds: [broll.get(q.id)!.next()?.id].filter(Boolean) as string[], text: {} });
        });
        break;
      }
      case "a": hero(t.start, t.end); break;
      case "b": {
        const mid = Math.min(t.start + SHOT * 1.3, t.end);
        brollShots(t.start, mid, "normal");
        if (t.end - mid > MIN_SHOT) hero(mid, t.end);
        break;
      }
      case "c": brollShots(t.start, t.end, "normal", p!.highlights); break;
      case "d": brollShots(t.start, t.end, "sober", [p!.weakness]); break;
      case "e": brollShots(t.start, t.end, "normal", [p!.bestFor]); break;
      case "f":
        push({ ...base, type: "social-proof", start: t.start, end: t.end, assetIds: [bgs.get(p!.id)!.next()?.id, cuts.get(p!.id)!.next()?.id].filter(Boolean) as string[], mood: "hype",
          text: { ...badge, ...Object.fromEntries(p!.highlights.slice(0, 3).map((h, i) => [`spec${i + 1}`, h])), rating: p!.rating ? p!.rating.value.toFixed(1).replace(".", ",") : "", sales: p!.sales ? String(p!.sales.value) : "" } });
        break;
      case "g":
        push({ ...base, type: "price-card", start: t.start, end: t.end, assetIds: [cuts.get(p!.id)!.next()?.id, bgs.get(p!.id)!.next()?.id].filter(Boolean) as string[],
          text: { ...badge, price: `${brl(p!.priceMin)} a ${brl(p!.priceMax)}`, stock: p!.readyStockBR ? "Pronta-entrega no Brasil" : "Via importação", store: storeLabel(p!) } });
        break;
      case "h":
        push({ ...base, type: "cta", start: t.start, end: t.end, assetIds: [cuts.get(p!.id)!.next()?.id].filter(Boolean) as string[], mood: "hype", text: { ...badge, cta: "Link na descrição", sub: "Confira o preço de hoje" } });
        break;
      case "summary": {
        // grade com os 5; cada pedaço destaca um produto, na ordem da fala (5 → 1)
        chunks(t.start, t.end, (t.end - t.start) / 5).forEach(([s, e], i) => {
          push({ ...base, type: "summary-grid", start: s, end: e, assetIds: [5, 4, 3, 2, 1].flatMap((r) => cuts.get(byRank.get(r)!.id)!.next()?.id ?? []), motion: "none", text: { highlight: String(5 - i) } });
        });
        break;
      }
      case "outro":
        push({ ...base, type: "cta", start: t.start, end: t.end, assetIds: [], mood: "hype", text: { cta: "Links na descrição", sub: "Qual deles você levaria? Comenta aí!" } });
        break;
    }
  }

  // capítulos (YouTube: começa em 0:00, ≥ 3 capítulos, cada um ≥ 10 s)
  const chapters = [{ start: 0, label: "Introdução" }];
  for (const seg of script.segments) {
    const s = segTime.get(seg.id)!;
    if (seg.kind === "a") chapters.push({ start: Math.floor(s.start), label: `${ordinal(seg.rank!)} ${byRank.get(seg.rank!)!.name}` });
    if (seg.kind === "summary") chapters.push({ start: Math.floor(s.start), label: "Resumo" });
    if (seg.kind === "outro") chapters.push({ start: Math.floor(s.start), label: "Dica final" });
  }
  const validChapters = chapters.filter((c, i) => i === chapters.length - 1 ? align.duration - c.start >= 10 : chapters[i + 1].start - c.start >= 10);

  return { fps: 30, width: 1920, height: 1080, duration: align.duration, audio: align.audio, brand: BRAND, scenes, chapters: validChapters };
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const positionLabel = (r: number) => ({ 5: "5º lugar", 4: "4º lugar", 3: "3º lugar · bronze", 2: "2º lugar · prata", 1: "1º lugar · campeão" } as Record<number, string>)[r];
const storeLabel = (p: Product) => ({ shopee: "Shopee", mercadolivre: "Mercado Livre", amazon: "Amazon", aliexpress: "AliExpress", outro: "" })[p.marketplace];

export function runTimeline(slug: string) {
  const tl = buildTimeline(
    readJson(slug, "products.json", ProductsFile),
    readJson(slug, "script.json", ScriptFile),
    readJson(slug, "alignment.json", AlignmentFile),
    readJson(slug, "assets/manifest.json", AssetManifest),
  );
  writeJson(slug, "timeline.json", tl);
  const counts = tl.scenes.reduce<Record<string, number>>((m, s) => ((m[s.type] = (m[s.type] ?? 0) + 1), m), {});
  const avg = tl.scenes.reduce((a, s) => a + s.end - s.start, 0) / tl.scenes.length;
  console.log(`${tl.scenes.length} cenas · corte médio ${avg.toFixed(1)}s ·`, counts);
  return tl;
}
