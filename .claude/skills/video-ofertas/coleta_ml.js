// Coleta de anúncios do Mercado Livre pelo navegador embutido (logado).
// Cole/execute este arquivo inteiro com javascript_tool numa aba em
// https://www.mercadolivre.com.br/... (precisa ser www, mesma origem dos anúncios).
// Depois:
//   __lote(urls)            -> roda em 2º plano: __lote(urls).then(()=>window.__status='fim')
//   status: JSON.parse(localStorage.prod) / window.__status
//   __conv()                -> lista no formato do produtos.json, ordenada por preço
// Na página de busca (lista.mercadolivre.com.br), use __cards() para listar candidatos.

window.__cards = () => [...document.querySelectorAll('.poly-card')].map(c => {
  const a = [...c.querySelectorAll('a')].map(x => x.href).find(h => /^https:\/\/(www|produto)\.mercadolivre\.com\.br\//.test(h));
  const t = c.querySelector('.poly-component__title')?.textContent || '';
  const p = c.querySelector('.poly-price__current .andes-money-amount__fraction')?.textContent;
  return a && { t: t.slice(0, 75), p, u: a.split('#')[0].split('?')[0] };   // anúncios patrocinados (click1) ficam de fora
}).filter(Boolean);

window.__ext = (w) => {
  const d = w.document;
  const st = [...d.scripts].map(s => s.textContent).find(t => t.includes('"technical_specifications"')) || '';
  const pick = (k) => { const i = st.indexOf(k); return i < 0 ? '' : st.slice(i, i + 20000); };
  const pics = [...pick('"pictures":[').split('"previews"')[0].matchAll(/"id":"([0-9]+-ML[AB][0-9]+_[0-9]+)"/g)]
    .map(m => 'https://http2.mlstatic.com/D_NQ_NP_2X_' + m[1] + '-F.jpg');
  const specs = {};
  for (const m of pick('"technical_specifications"').matchAll(/\{"id":"([^"]+)","text":"([^"]+)"\}/g)) specs[m[1]] = m[2].replace(/\\u002F/g, '/');
  const pt = (d.querySelector('#price')?.innerText || d.querySelector('.ui-pdp-price')?.innerText || '').replace(/\s+/g, ' ');
  const ship = (d.querySelector('#shipping_summary, #buybox-form')?.innerText || '');
  return { t: d.querySelector('h1')?.textContent.trim(), priceTxt: pt.slice(0, 200), frete: /grátis/i.test(ship), imgs: pics.slice(0, 8), specs };
};

// Abre cada anúncio num iframe escondido, espera o preço final renderizar e extrai.
// Cada chamada do javascript_tool tem limite de 45 s: dispare sem await e consulte o progresso.
window.__lote = async (urls) => {
  const out = JSON.parse(localStorage.getItem('prod') || '{}');
  for (const u of urls) {
    if (out[u] && out[u].priceTxt) continue;
    const f = document.createElement('iframe');
    f.style.cssText = 'position:fixed;left:-3000px;width:1200px;height:900px';
    f.src = u; document.body.appendChild(f);
    await new Promise(r => { f.onload = r; setTimeout(r, 15000); });
    for (let i = 0; i < 16; i++) {
      await new Promise(r => setTimeout(r, 700));
      const p = f.contentWindow?.document?.querySelector('#price, .ui-pdp-price');
      if (p && /Pix|cartão|x R\$/.test(p.innerText)) break;
    }
    await new Promise(r => setTimeout(r, 1200));
    try { out[u] = __ext(f.contentWindow); } catch (e) { out[u] = { erro: String(e) }; }   // produto.mercadolivre.com.br dá erro (outra origem)
    f.remove(); localStorage.setItem('prod', JSON.stringify(out));
  }
};

window.__conv = () => {
  const o = JSON.parse(localStorage.getItem('prod') || '{}');
  const n = s => +s.replace(/\s/g, '').replace(/\./g, '').replace(',', '.');
  const res = [];
  for (const [u, x] of Object.entries(o)) {
    if (x.erro || !x.priceTxt) continue;
    const t = x.priceTxt.replace(/ , /g, ',');
    const nums = [...t.matchAll(/R\$ ?([\d.]+(?:,\d{2})?)/g)].map(m => n(m[1]));
    let preco = null, de = null, pix = null;
    // Formatos vistos: "R$ 293 R$ 269,56 8% OFF no Pix ou R$ 293 em 6x ..." (cartão 293, Pix 269,56)
    //                  "R$ 960,20 R$ 419,90 56% OFF 12x R$ 40,60 no cartão" (de 960,20 por 419,90)
    //                  "R$ 989,90 R$ 620,41 37% OFF no Pix ou R$ 729,90 em outros meios"
    const mPix = t.match(/R\$ ?([\d.]+(?:,\d{2})?)\s*(?:\d+% OFF)?\s*no Pix/);
    const mOu = t.match(/ou R\$ ?([\d.]+(?:,\d{2})?)/);
    if (mPix) { pix = n(mPix[1]); preco = mOu ? n(mOu[1]) : pix; if (nums[0] > preco) de = nums[0]; if (pix >= preco) pix = null; }
    else if (/% OFF/.test(t) && nums.length > 1 && nums[0] > nums[1]) { de = nums[0]; preco = nums[1]; }
    else preco = nums[0];
    const mp = t.match(/(\d+)x R\$ ?([\d.]+(?:,\d{2})?)\s*(sem juros)?/);
    const parcelas = mp ? `${mp[1]}x de R$ ${mp[2]}${mp[3] ? ' sem juros' : ''}` : null;
    const g = k => x.specs[k];
    const chips = [];
    const dim = g('Largura x Profundidade x Altura') || [g('Largura'), g('Profundidade'), g('Altura')].filter(Boolean).join(' x ');
    if (dim) { const v = dim.match(/[\d.,]+/g); chips.push((v && v.length === 3 ? `L ${v[0]} x P ${v[1]} x A ${v[2]} cm` : dim).replace(/(\d)\.(\d)/g, '$1,$2')); }
    const mat = g('Materiais da estrutura') || g('Material da estrutura') || g('Material'); if (mat) chips.push(mat.slice(0, 18));
    const pt = g('Quantidade de portas'), gv = g('Quantidade de gavetas');
    const pg = [pt && pt !== '0' && pt + ' portas', gv && gv !== '0' && gv + ' gavetas'].filter(Boolean).join(' · '); if (pg) chips.push(pg);
    if (/sim/i.test(g('Com espelho') || '')) chips.push('Com espelho');
    else if (/correr/i.test(g('Tipos de abertura das portas') || '')) chips.push('Portas de correr');
    else if (/sim/i.test(g('Com pés') || '')) chips.push('Com pés');
    const r = { nome: x.t.replace(/\s+Cor\s.*$/i, '').trim(), specs: chips.slice(0, 4), preco, preco_de: de, preco_pix: pix, parcelas, frete_gratis: x.frete, imgs: x.imgs.slice(0, 6), link: u };
    for (const k of Object.keys(r)) if (r[k] === null) delete r[k];
    res.push(r);
  }
  return res.sort((a, b) => a.preco - b.preco);
};
'coleta_ml carregado';
