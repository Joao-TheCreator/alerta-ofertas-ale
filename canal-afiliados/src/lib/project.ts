import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { z } from "zod";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const projectDir = (slug: string) => path.join(ROOT, "projects", slug);
export const projectPath = (slug: string, ...p: string[]) => path.join(projectDir(slug), ...p);

/** Python com faster-whisper: PYTHON do .env, senão "python" no Windows e "python3" no resto */
export const PYTHON = process.env.PYTHON || (process.platform === "win32" ? "python" : "python3");

export function readJson<T extends z.ZodTypeAny>(slug: string, file: string, schema: T): z.infer<T> {
  const raw = JSON.parse(fs.readFileSync(projectPath(slug, file), "utf8"));
  return schema.parse(raw);
}

export function writeJson(slug: string, file: string, data: unknown) {
  const p = projectPath(slug, file);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(data, null, 2) + "\n");
  console.log(`✔ ${path.relative(ROOT, p)}`);
}

export const slugify = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** fetch com User-Agent de navegador e idioma pt-BR */
export async function get(url: string, init: RequestInit = {}) {
  const res = await fetch(url, {
    ...init,
    headers: { "User-Agent": "Mozilla/5.0", "Accept-Language": "pt-BR,pt;q=0.9", ...(init.headers ?? {}) },
  });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res;
}

export async function download(url: string, dest: string) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const res = await get(url);
  fs.writeFileSync(dest, Buffer.from(await res.arrayBuffer()));
  return dest;
}
