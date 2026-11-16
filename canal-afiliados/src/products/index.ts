// Etapa 2 — produtos + comissão.
//  • com credenciais Shopee: `products <slug> --shopee "<palavra-chave>"` grava
//    candidates.json ordenado por score para escolhermos os 5.
//  • sempre: valida products.json (preenchido por nós) e mostra o potencial de comissão.
import fs from "node:fs";
import { projectPath, readJson, writeJson } from "../lib/project.js";
import { ProductsFile } from "../types.js";
import { hasShopee, offerScore, searchOffers } from "./shopee.js";

export async function runProducts(slug: string, args: string[]) {
  const i = args.indexOf("--shopee");
  if (i >= 0) {
    if (!hasShopee()) throw new Error("Defina SHOPEE_APP_ID e SHOPEE_APP_SECRET no .env");
    const kw = args[i + 1];
    const [top, comm] = await Promise.all([searchOffers(kw, 2), searchOffers(kw, 5)]);
    const all = new Map([...top, ...comm].map((o) => [o.itemId, { ...o, score: offerScore(o) }]));
    const ranked = [...all.values()].sort((a, b) => b.score - a.score);
    writeJson(slug, "candidates.json", ranked);
    console.table(ranked.slice(0, 15).map((o) => ({
      produto: o.productName.slice(0, 50), comissão: `${(+o.commissionRate * 100).toFixed(1)}%`,
      preço: o.priceMin, vendas: o.sales, nota: o.ratingStar, score: o.score,
    })));
    return;
  }

  if (!fs.existsSync(projectPath(slug, "products.json")))
    throw new Error(`Crie projects/${slug}/products.json (formato: Product em src/types.ts)`);
  const file = readJson(slug, "products.json", ProductsFile);
  const ranks = file.products.map((p) => p.rank).sort().join("");
  if (ranks !== "12345") throw new Error(`ranks devem ser 1..5 (achei ${ranks})`);

  const warnings: string[] = [];
  for (const p of file.products) {
    if (!p.affiliateUrl) warnings.push(`${p.id}: sem link de afiliado (CTA vai para "link na descrição" genérico)`);
    if (p.commissionPct == null) warnings.push(`${p.id}: comissão desconhecida`);
    if (!p.sales) warnings.push(`${p.id}: sem dado de vendas → roteiro omite número na prova social`);
    const inbox = projectPath(slug, "inbox", p.id);
    const inboxCount = fs.existsSync(inbox) ? fs.readdirSync(inbox).length : 0;
    if (p.imageUrls.length + inboxCount < 3) warnings.push(`${p.id}: menos de 3 imagens`);
  }
  const best = [...file.products].sort((a, b) => a.rank - b.rank)[0];
  if (!best.readyStockBR) warnings.push(`#1 (${best.id}) não tem pronta-entrega no BR — o campeão deveria ser o mais fácil de comprar`);

  console.table(file.products.sort((a, b) => a.rank - b.rank).map((p) => ({
    "#": p.rank, produto: p.name, loja: p.marketplace,
    preço: `${p.priceMin}–${p.priceMax}`, comissão: p.commissionPct == null ? "?" : `${p.commissionPct}%`,
    "R$/venda": p.commissionPct == null ? "?" : ((p.priceMin * p.commissionPct) / 100).toFixed(0),
    BR: p.readyStockBR ? "sim" : "import",
  })));
  warnings.forEach((w) => console.warn("⚠ " + w));
  console.log("✔ products.json válido");
}
