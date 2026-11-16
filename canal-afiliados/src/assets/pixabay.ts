// Pixabay API — https://pixabay.com/api/docs/ (licença permite uso comercial sem atribuição)
// Regra do canal: b-roll sempre com pessoas → buscamos na categoria "people".
import { get } from "../lib/project.js";

const key = () => process.env.PIXABAY_API_KEY!;
export type Hit = { id: number; url: string; pageURL: string };

export async function pixabayImages(q: string, n = 3, category = "people"): Promise<Hit[]> {
  const u = `https://pixabay.com/api/?key=${key()}&q=${encodeURIComponent(q)}&category=${category}&image_type=photo&orientation=horizontal&min_width=1920&safesearch=true&per_page=${Math.max(3, n)}&lang=pt`;
  const j: any = await (await get(u)).json();
  return j.hits.slice(0, n).map((h: any) => ({ id: h.id, url: h.largeImageURL, pageURL: h.pageURL }));
}

export async function pixabayVideos(q: string, n = 2, category = "people"): Promise<Hit[]> {
  const u = `https://pixabay.com/api/videos/?key=${key()}&q=${encodeURIComponent(q)}&category=${category}&min_width=1920&safesearch=true&per_page=${Math.max(3, n)}&lang=pt`;
  const j: any = await (await get(u)).json();
  return j.hits.slice(0, n).map((h: any) => ({ id: h.id, url: (h.videos.large?.url || h.videos.medium.url) as string, pageURL: h.pageURL }));
}
