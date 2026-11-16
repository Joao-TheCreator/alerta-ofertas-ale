// Contrato entre as etapas da pipeline e a composição HyperFrames.
// Cada etapa grava um destes objetos em projects/<slug>/*.json.
import { z } from "zod";

/* ---------- Etapa 1: demanda ---------- */
export const DemandVideo = z.object({
  videoId: z.string(),
  title: z.string(),
  channel: z.string(),
  channelId: z.string().optional(),
  views: z.number(),
  publishedText: z.string().optional(),
  ageMonths: z.number().optional(),
  channelSubs: z.number().optional(),
  viewsPerSub: z.number().optional(),
});
export type DemandVideo = z.infer<typeof DemandVideo>;

export const DemandCategory = z.object({
  category: z.string(),
  queries: z.array(z.string()),
  videos: z.array(DemandVideo),
  metrics: z.object({
    totalViews: z.number(),
    medianViews: z.number(),
    channelsOver50k: z.number(), // "múltiplos canais recebendo views"
    smallChannelHits: z.number(), // canal < 50k inscritos com vídeo > 100k views
    recentHits: z.number(), // vídeos > 50k views com menos de 12 meses
    freshSupply: z.number(), // vídeos dos últimos 6 meses (oferta recente)
    topChannelShare: z.number(), // "interesse não depende de um único criador"
    score: z.number(),
  }),
});
export type DemandCategory = z.infer<typeof DemandCategory>;

/* ---------- Etapa 2: produtos ---------- */
export const Sourced = <T extends z.ZodTypeAny>(v: T) =>
  z.object({ value: v, source: z.string() }); // todo número citado no roteiro tem fonte

export const Product = z.object({
  rank: z.number().int().min(1).max(5),
  id: z.string(), // slug: "eilik"
  name: z.string(),
  brand: z.string().optional(),
  marketplace: z.enum(["shopee", "mercadolivre", "amazon", "aliexpress", "outro"]),
  affiliateUrl: z.string().url().or(z.literal("")),
  commissionPct: z.number().nullable(),
  priceMin: z.number(),
  priceMax: z.number(),
  readyStockBR: z.boolean(), // pronta-entrega no Brasil
  sales: Sourced(z.number()).nullable(),
  rating: Sourced(z.number()).nullable(),
  highlights: z.array(z.string()).min(2),
  weakness: z.string(),
  bestFor: z.string(),
  imageUrls: z.array(z.string()),
  videoUrls: z.array(z.string()).default([]),
  pixabayQueries: z.array(z.string()).default([]),
});
export type Product = z.infer<typeof Product>;

export const ProductsFile = z.object({
  category: z.string(),
  products: z.array(Product).length(5),
});
export type ProductsFile = z.infer<typeof ProductsFile>;

/* ---------- Etapa 3: roteiro ---------- */
// a=abertura de posição b=sacada c=recursos d=por que não subiu
// e=para quem é f=prova social g=preço h=CTA
export const BlockKind = z.enum(["hook", "a", "b", "c", "d", "e", "f", "g", "h", "summary", "outro"]);
export type BlockKind = z.infer<typeof BlockKind>;

export const Segment = z.object({
  id: z.string(), // "hook", "5a", "5b", ... "summary", "outro"
  kind: BlockKind,
  rank: z.number().int().min(1).max(5).nullable(),
  productId: z.string().nullable(),
  text: z.string(),
});
export type Segment = z.infer<typeof Segment>;

export const ScriptFile = z.object({
  title: z.string(),
  segments: z.array(Segment),
});
export type ScriptFile = z.infer<typeof ScriptFile>;

/* ---------- Etapa 4: assets ---------- */
export const Asset = z.object({
  id: z.string(),
  productId: z.string().nullable(),
  type: z.enum(["image", "video", "cutout"]),
  path: z.string(), // relativo a projects/<slug>/
  source: z.string(), // URL ou arquivo de origem
  license: z.string(), // "pixabay-content-license" | "anuncio-marketplace" | ...
  tags: z.array(z.string()).default([]), // "humano" = cena com pessoa (regra do b-roll)
  width: z.number().optional(),
  height: z.number().optional(),
});
export type Asset = z.infer<typeof Asset>;
export const AssetManifest = z.object({ assets: z.array(Asset) });
export type AssetManifest = z.infer<typeof AssetManifest>;

/* ---------- Etapa 5: narração ---------- */
export const Word = z.object({ w: z.string(), start: z.number(), end: z.number() });
export const AlignedSegment = z.object({ id: z.string(), start: z.number(), end: z.number(), confidence: z.number() });
export type AlignedSegment = z.infer<typeof AlignedSegment>;
export const AlignmentFile = z.object({
  audio: z.string(),
  duration: z.number(),
  words: z.array(Word),
  segments: z.array(AlignedSegment),
});
export type AlignmentFile = z.infer<typeof AlignmentFile>;

/* ---------- Etapa 6: timeline (entra no HyperFrames) ---------- */
export const SceneType = z.enum([
  "broll-rank", // b-roll com pessoa + selo de ranking
  "product-hero", // recorte flutuando no pedestal + placa da marca
  "spec-callout", // b-roll + selo de recurso
  "social-proof", // anel da nota + contador de vendas + destaques
  "price-card",
  "cta",
  "summary-grid",
  "intro",
]);
export type SceneType = z.infer<typeof SceneType>;

export const Scene = z.object({
  id: z.string(),
  type: SceneType,
  start: z.number(),
  end: z.number(),
  segmentId: z.string(),
  rank: z.number().nullable(),
  productId: z.string().nullable(),
  assetIds: z.array(z.string()),
  text: z.record(z.string(), z.string()).default({}), // textos de overlay
  motion: z.enum(["kenburns-in", "kenburns-out", "float", "pan-left", "pan-right", "none"]).default("kenburns-in"),
  mood: z.enum(["normal", "sober", "hype"]).default("normal"),
});
export type Scene = z.infer<typeof Scene>;

export const Timeline = z.object({
  fps: z.number(),
  width: z.number(),
  height: z.number(),
  duration: z.number(),
  audio: z.string(),
  brand: z.object({ name: z.string(), accent: z.string() }),
  scenes: z.array(Scene),
  chapters: z.array(z.object({ start: z.number(), label: z.string() })),
});
export type Timeline = z.infer<typeof Timeline>;
