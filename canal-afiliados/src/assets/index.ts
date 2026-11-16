// Etapa 4 — assets. Fontes, em ordem:
//  1. projects/<slug>/inbox/<productId>/*          → fotos e vídeos do produto salvos dos anúncios
//     projects/<slug>/inbox/<productId>/pessoas/*  → cenas com PESSOAS usando o produto (b-roll)
//     projects/<slug>/inbox/_geral/pessoas/*       → pessoas no contexto da categoria (b-roll de apoio)
//  2. products.json imageUrls                      → baixadas automaticamente
//  3. Pixabay (PIXABAY_API_KEY), categoria "people" → b-roll com pessoas por palavra-chave
// Regra do canal: todo b-roll mostra uma pessoa (identificação). Fotos só do produto
// vão para recortes e fundos; o b-roll vem das pastas "pessoas" e do Pixabay.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import sharp from "sharp";
import { download, projectPath, readJson, writeJson } from "../lib/project.js";
import { ProductsFile, type Asset } from "../types.js";
import { pixabayImages, pixabayVideos } from "./pixabay.js";
import { cutout } from "./cutout.js";

const IMG = /\.(jpe?g|png|webp|avif)$/i;
const VID = /\.(mp4|mov|webm|mkv)$/i;

export async function runAssets(slug: string, opts: { cutouts?: number } = {}) {
  const products = readJson(slug, "products.json", ProductsFile);
  const rel = (...p: string[]) => path.join("assets", ...p).split(path.sep).join("/");
  const abs = (...p: string[]) => projectPath(slug, "assets", ...p);
  const assets: Asset[] = [];
  const add = (a: Asset) => (assets.push(a), a);

  for (const p of products.products) {
    console.log(`… #${p.rank} ${p.name}`);
    const productImgs: Asset[] = [];

    // 1. inbox: fotos do produto e cenas com pessoas
    productImgs.push(...(await ingest(slug, projectPath(slug, "inbox", p.id), p.id, "in", ["produto"], add)));
    await ingest(slug, projectPath(slug, "inbox", p.id, "pessoas"), p.id, "pessoa", ["produto", "humano"], add);

    // 2. URLs do products.json
    for (const [i, url] of p.imageUrls.entries()) {
      try {
        const tmp = abs("raw", p.id, `url-${i}`);
        await download(url, tmp);
        const out = abs(p.id, `img-${i}.jpg`);
        await toJpg(tmp, out);
        productImgs.push(add({ id: `${p.id}-img-${i}`, productId: p.id, type: "image", path: rel(p.id, `img-${i}.jpg`), source: url, license: "anuncio-marketplace", tags: ["produto"] }));
      } catch (e) {
        console.warn(`  ! imagem ${url}: ${(e as Error).message}`);
      }
    }

    // recortes sem fundo das primeiras imagens (produto flutuando)
    for (const [i, img] of productImgs.slice(0, opts.cutouts ?? 2).entries()) {
      try {
        const out = abs(p.id, `cutout-${i}.png`);
        await cutout(projectPath(slug, img.path), out);
        add({ id: `${p.id}-cut-${i}`, productId: p.id, type: "cutout", path: rel(p.id, `cutout-${i}.png`), source: img.source, license: img.license, tags: ["produto", "recorte"] });
      } catch (e) {
        console.warn(`  ! recorte ${img.id}: ${(e as Error).message}`);
      }
    }

    // 3. Pixabay (categoria people): b-roll com pessoas
    if (process.env.PIXABAY_API_KEY) {
      for (const q of p.pixabayQueries) {
        for (const hit of await pixabayVideos(q, 2)) {
          const out = abs(p.id, `pxv-${hit.id}.mp4`);
          if (!fs.existsSync(out)) await download(hit.url, out);
          add({ id: `${p.id}-pxv-${hit.id}`, productId: p.id, type: "video", path: rel(p.id, `pxv-${hit.id}.mp4`), source: hit.pageURL, license: "pixabay-content-license", tags: [q, "humano"] });
        }
        for (const hit of await pixabayImages(q, 3)) {
          const out = abs(p.id, `pxi-${hit.id}.jpg`);
          if (!fs.existsSync(out)) await toJpg(await download(hit.url, abs("raw", `pxi-${hit.id}`)), out);
          add({ id: `${p.id}-pxi-${hit.id}`, productId: p.id, type: "image", path: rel(p.id, `pxi-${hit.id}.jpg`), source: hit.pageURL, license: "pixabay-content-license", tags: [q, "humano"] });
        }
      }
    }
  }
  await ingest(slug, projectPath(slug, "inbox", "_geral", "pessoas"), null, "pessoa", ["humano"], add);
  if (!process.env.PIXABAY_API_KEY) console.warn("⚠ PIXABAY_API_KEY ausente: sem b-roll do Pixabay");

  writeJson(slug, "assets/manifest.json", { assets });
  const count = (pid: string, t: string) => assets.filter((a) => a.productId === pid && a.type === t).length;
  const human = (pid: string | null) => assets.filter((a) => a.productId === pid && a.tags.includes("humano")).length;
  console.table(products.products.map((p) => ({ produto: p.id, imagens: count(p.id, "image"), recortes: count(p.id, "cutout"), vídeos: count(p.id, "video"), "com pessoas": human(p.id) })));
  console.log(`b-roll geral com pessoas (_geral/pessoas): ${human(null)}`);
  for (const p of products.products)
    if (human(p.id) < 3) console.warn(`⚠ ${p.id}: só ${human(p.id)} cena(s) com pessoas — regra do canal pede b-roll humano (mín. 3 por produto). Salve em inbox/${p.id}/pessoas/`);
}

/** importa fotos e vídeos de uma pasta; devolve as imagens importadas */
async function ingest(slug: string, dir: string, productId: string | null, prefix: string, tags: string[], add: (a: Asset) => Asset) {
  const imgs: Asset[] = [];
  if (!fs.existsSync(dir)) return imgs;
  const owner = productId ?? "_geral";
  const relp = (p: string) => path.relative(projectPath(slug), p).split(path.sep).join("/");
  for (const f of fs.readdirSync(dir).sort()) {
    const src = path.join(dir, f);
    if (!fs.statSync(src).isFile()) continue;
    const base = f.replace(/\.[^.]+$/, "").replace(/[^a-z0-9-]+/gi, "-");
    if (IMG.test(f)) {
      const out = projectPath(slug, "assets", owner, `${prefix}-${base}.jpg`);
      await toJpg(src, out);
      imgs.push(add({ id: `${owner}-${prefix}-${base}`, productId, type: "image", path: relp(out), source: relp(src), license: "anuncio-marketplace", tags }));
    } else if (VID.test(f)) {
      const out = projectPath(slug, "assets", owner, `${prefix}-${base}.mp4`);
      fs.mkdirSync(path.dirname(out), { recursive: true });
      // normaliza para 1080p/30fps sem áudio (b-roll)
      execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", src, "-an", "-vf", "scale=-2:1080,fps=30", "-c:v", "libx264", "-crf", "20", out]);
      add({ id: `${owner}-${prefix}v-${base}`, productId, type: "video", path: relp(out), source: relp(src), license: "anuncio-marketplace", tags: [...tags, "anuncio"] });
    }
  }
  return imgs;
}

async function toJpg(src: string, out: string) {
  fs.mkdirSync(path.dirname(out), { recursive: true });
  await sharp(src).rotate().resize({ width: 1920, height: 1920, fit: "inside", withoutEnlargement: true }).flatten({ background: "#ffffff" }).jpeg({ quality: 90 }).toFile(out);
  return out;
}
