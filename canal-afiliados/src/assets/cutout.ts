// Remove o fundo da foto do produto e recorta as bordas transparentes,
// gerando o PNG usado nas cenas com o produto flutuando.
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import { removeBackground } from "@imgly/background-removal-node";
import sharp from "sharp";

export async function cutout(src: string, out: string) {
  const blob = await removeBackground(pathToFileURL(src).href, { output: { format: "image/png" } });
  const png = Buffer.from(await blob.arrayBuffer());
  const trimmed = await sharp(png).trim().png().toBuffer();
  // margem transparente para a sombra/rotação não cortarem
  await sharp(trimmed).extend({ top: 40, bottom: 40, left: 40, right: 40, background: { r: 0, g: 0, b: 0, alpha: 0 } }).toFile(out);
  if (!fs.existsSync(out)) throw new Error("falha ao gravar recorte");
}
