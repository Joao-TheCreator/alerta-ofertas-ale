// Busca no YouTube. Com YOUTUBE_API_KEY usa a Data API v3; sem ela, lê o
// ytInitialData da página pública de resultados (suficiente para validação).
import { get } from "../lib/project.js";
import type { DemandVideo } from "../types.js";

const parseCount = (s: string | undefined): number => {
  if (!s) return 0;
  const m = s.replace(/\s/g, " ").match(/([\d.,]+)\s*(mil|mi|bi)?/i);
  if (!m) return 0;
  const unit = m[2]?.toLowerCase();
  // "2.089" (milhar com ponto) vs "17,7 mil" (decimal com vírgula)
  const n = unit ? parseFloat(m[1].replace(/\./g, "").replace(",", ".")) : parseInt(m[1].replace(/[.,]/g, ""), 10);
  return Math.round(n * (unit === "mil" ? 1e3 : unit === "mi" ? 1e6 : unit === "bi" ? 1e9 : 1));
};

const parseAgeMonths = (s: string | undefined): number | undefined => {
  if (!s) return undefined;
  const m = s.match(/(\d+)\s*(segundo|minuto|hora|dia|semana|m[eê]s|meses|ano)/i);
  if (!m) return undefined;
  const n = +m[1];
  const u = m[2].toLowerCase();
  if (u.startsWith("ano")) return n * 12;
  if (u.startsWith("m")) return u.startsWith("minuto") ? 0 : n;
  if (u.startsWith("semana")) return n / 4.3;
  if (u.startsWith("dia")) return n / 30;
  return 0;
};

function* walk(o: unknown, key: string): Generator<any> {
  if (Array.isArray(o)) for (const v of o) yield* walk(v, key);
  else if (o && typeof o === "object") {
    if (key in o) yield (o as any)[key];
    for (const v of Object.values(o)) yield* walk(v, key);
  }
}

const initialData = (html: string) => {
  const m = html.match(/var ytInitialData = (\{.*?\});<\/script>/s);
  if (!m) throw new Error("ytInitialData não encontrado");
  return JSON.parse(m[1]);
};

export async function searchVideos(query: string): Promise<DemandVideo[]> {
  const key = process.env.YOUTUBE_API_KEY;
  if (key) return searchApi(query, key);
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&gl=BR&hl=pt`;
  let data: unknown;
  for (let i = 0; ; i++) {
    try {
      data = initialData(await (await get(url)).text());
      break;
    } catch (e) {
      if (i >= 2) throw e;
      await new Promise((r) => setTimeout(r, 2000 * (i + 1)));
    }
  }
  const out: DemandVideo[] = [];
  for (const r of walk(data, "videoRenderer")) {
    const owner = r.ownerText?.runs?.[0];
    out.push({
      videoId: r.videoId,
      title: r.title?.runs?.map((x: any) => x.text).join("") ?? "",
      channel: owner?.text ?? "",
      channelId: owner?.navigationEndpoint?.browseEndpoint?.browseId,
      views: parseCount(r.viewCountText?.simpleText),
      publishedText: r.publishedTimeText?.simpleText,
      ageMonths: parseAgeMonths(r.publishedTimeText?.simpleText),
    });
  }
  return out;
}

const subsCache = new Map<string, number | undefined>();
export async function channelSubs(channelId: string): Promise<number | undefined> {
  if (subsCache.has(channelId)) return subsCache.get(channelId);
  let subs: number | undefined;
  try {
    const html = await (await get(`https://www.youtube.com/channel/${channelId}?hl=pt`)).text();
    const m = html.match(/"([\d.,]+\s*(?:mil|mi)?)\s+inscritos"/);
    subs = m ? parseCount(m[1]) : undefined;
  } catch {
    subs = undefined;
  }
  subsCache.set(channelId, subs);
  return subs;
}

async function searchApi(query: string, key: string): Promise<DemandVideo[]> {
  const base = "https://www.googleapis.com/youtube/v3";
  const s: any = await (
    await get(`${base}/search?part=snippet&type=video&maxResults=25&regionCode=BR&relevanceLanguage=pt&q=${encodeURIComponent(query)}&key=${key}`)
  ).json();
  const ids = s.items.map((i: any) => i.id.videoId).join(",");
  const v: any = await (await get(`${base}/videos?part=statistics,snippet&id=${ids}&key=${key}`)).json();
  return v.items.map((i: any) => ({
    videoId: i.id,
    title: i.snippet.title,
    channel: i.snippet.channelTitle,
    channelId: i.snippet.channelId,
    views: +i.statistics.viewCount,
    publishedText: i.snippet.publishedAt,
    ageMonths: (Date.now() - Date.parse(i.snippet.publishedAt)) / (30 * 864e5),
  }));
}
