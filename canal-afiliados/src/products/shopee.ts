// Shopee Afiliados — Open API (GraphQL). Requer SHOPEE_APP_ID / SHOPEE_APP_SECRET,
// obtidos em affiliate.shopee.com.br → Open API após a conta ser aprovada.
// Assinatura: SHA256(appId + timestamp + payload + secret).
import crypto from "node:crypto";

const ENDPOINT = "https://open-api.affiliate.shopee.com.br/graphql";

export type ShopeeOffer = {
  itemId: number;
  productName: string;
  commissionRate: string; // "0.08" = 8%
  priceMin: string;
  priceMax: string;
  sales: number;
  ratingStar: string;
  imageUrl: string;
  offerLink: string; // link de afiliado
  productLink: string;
  shopName: string;
};

export const hasShopee = () => !!(process.env.SHOPEE_APP_ID && process.env.SHOPEE_APP_SECRET);

async function gql<T>(query: string): Promise<T> {
  const appId = process.env.SHOPEE_APP_ID!;
  const secret = process.env.SHOPEE_APP_SECRET!;
  const payload = JSON.stringify({ query });
  const ts = Math.floor(Date.now() / 1000);
  const sig = crypto.createHash("sha256").update(`${appId}${ts}${payload}${secret}`).digest("hex");
  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `SHA256 Credential=${appId}, Timestamp=${ts}, Signature=${sig}`,
    },
    body: payload,
  });
  const json: any = await res.json();
  if (json.errors) throw new Error(`Shopee: ${JSON.stringify(json.errors)}`);
  return json.data;
}

/** sortType 2 = mais vendidos; 5 = maior comissão */
export async function searchOffers(keyword: string, sortType = 2, limit = 30): Promise<ShopeeOffer[]> {
  const q = `{ productOfferV2(keyword: ${JSON.stringify(keyword)}, sortType: ${sortType}, page: 1, limit: ${limit}) {
    nodes { itemId productName commissionRate priceMin priceMax sales ratingStar imageUrl offerLink productLink shopName }
  } }`;
  const data = await gql<{ productOfferV2: { nodes: ShopeeOffer[] } }>(q);
  return data.productOfferV2.nodes;
}

/** score ≈ comissão esperada por venda × proxy de conversão */
export const offerScore = (o: ShopeeOffer) =>
  +(+o.commissionRate * +o.priceMin * Math.log10(10 + o.sales) * (+o.ratingStar / 5)).toFixed(2);
