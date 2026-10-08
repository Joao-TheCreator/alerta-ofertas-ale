---
name: video-ofertas
description: Cria vídeos de YouTube de ofertas/achadinhos de afiliado (Mercado Livre e similares) no formato "produto estático passando" — abertura com tema, um bloco por produto com fotos (mini-tour), nome, "ideal para…", medidas/especificações, preço de/por, selo de desconto, preço no Pix, parcelas, frete grátis e "link nº X na descrição", encerramento com inscreva-se e Grupo VIP. Gera também a descrição do YouTube com os links na ordem. Render em MP4 1920x1080 com HyperFrames, sem limite prático de duração. Use quando pedirem "vídeo de ofertas", "achadinhos", "vídeo com esses links/produtos", "vídeo do canal da minha mãe".
---

# Vídeo de ofertas (afiliado)

Fluxo: **produtos.json → montar.py → lint → snapshot → render → descrição**. O vídeo é gerado de dados: 5 ou 80 produtos dão o mesmo trabalho; só o render cresce (~2,7× a duração do vídeo; 10 min ≈ 25 min de render).

## 1. Projeto (caminho curto, obrigatório no Windows)

```bash
cd /c/hfp && npx -y hyperframes init <nome> --non-interactive
mkdir -p /c/hfp/<nome>/assets
```

OneDrive/Temp dão `ENAMETOOLONG` no render. Nome sugerido: `ofertas-AAAA-MM-DD-tema`.

## 2. produtos.json

Grave em `/c/hfp/<nome>/produtos.json`. Este é o contrato que o futuro agente de coleta do Mercado Livre vai preencher.

```json
{
  "titulo": "Achadinhos do dia",
  "subtitulo": "Cozinhas completas",
  "canal": "Nome do canal",
  "grupo_vip": "https://link-do-grupo (opcional)",
  "segundos_por_produto": 30,
  "intro_segundos": 40,
  "resolucao": "720p",
  "max_fotos": 6,
  "produtos": [
    {
      "nome": "Cozinha Compacta 4 Peças com Balcão",
      "destaque": "Ideal para espaços pequenos",
      "specs": ["L 1,60 m", "A 2,02 m", "P 0,45 m", "MDP 15 mm"],
      "preco": 899.9,
      "preco_de": 1299.9,
      "preco_pix": 854.9,
      "parcelas": "10x R$ 89,99 sem juros",
      "frete_gratis": true,
      "imgs": ["https://http2.mlstatic.com/...-O.jpg", "..."],
      "link": "https://mercadolivre.com/sec/xxxx"
    }
  ]
}
```

| Campo | Obrigatório | Observação |
|---|---|---|
| `nome`, `preco`, `link` | sim | `preco` em número (899.9). Nome é cortado em ~70 caracteres / 2 linhas: prefira nome curto e claro |
| `img` ou `imgs` | sim | URL ou caminho local; até 4 fotos (trocam em partes iguais do tempo do produto) |
| `preco_de` | não | gera preço riscado + selo `-X%` (calculado) |
| `preco_pix`, `parcelas`, `frete_gratis` | não | só aparecem se preenchidos |
| `specs` | não | até 4 chips curtos: medidas, capacidade, potência, voltagem, material |
| `destaque` | não | público/uso: "Ideal para espaços pequenos", "Cabe em apê" |

**Nunca inventar** preço, medida ou condição. Tirado da página do produto no dia; o que faltar, perguntar ou deixar fora. `link` deve ser o link de afiliado da conta do canal.

### Coleta automática no Mercado Livre (tema → produtos.json)

API pública (403) e curl/WebFetch (verificação anti-robô) **não funcionam**. Use o **navegador embutido logado** (o login fica salvo no perfil do app; se pedir login, peça ao usuário para entrar — nunca digite senha). Não leia páginas com `get_page_text`/screenshot: custa muito. Tudo via `javascript_tool` com `coleta_ml.js`, que devolve só uma linha por anúncio.

1. Busca: navegue para `https://lista.mercadolivre.com.br/<termo-com-hifens>` (e variações: `<termo>-solteiro`, `<termo>-100-mdf`, etc. para cobrir faixas de preço). A página demora; se `.poly-card` vier vazio, espere 5 s e repita. Rode o conteúdo de `coleta_ml.js` e depois `__cards()`; guarde em `localStorage` por página.
2. Escolha N produtos variados (deduplicar variações de cor; espalhar pela faixa de preço pedida; respeitar teto de preço do usuário). Salve a lista de URLs em `/c/hfp/<nome>/urls.json`.
3. Navegue a aba para qualquer anúncio `www.mercadolivre.com.br/...`, rode `coleta_ml.js` de novo (o `window` é novo), `localStorage.removeItem('prod')` e dispare **sem await**: `__lote(urls).then(()=>window.__status='fim')`. Consulte a cada ~40 s (`Object.keys(JSON.parse(localStorage.prod)).length`). ~8 s por anúncio. URLs `produto.mercadolivre.com.br` falham (outra origem): pule ou troque.
4. `JSON.stringify(__conv())` → revise: descarte anúncio com 1 foto, medida absurda ou quase duplicado; ajuste `destaque` (solteiro, cabe em quarto pequeno, espelho incluso, portas de correr, linha premium nos mais caros) e encurte nomes.
5. Para economizar saída, grave `imgs` como IDs (`951450-MLA96087942729_102025`) num `base.json` e converta com Python para URL `https://http2.mlstatic.com/D_NQ_NP_2X_<id>-F.jpg` (1200 px, baixa sem bloqueio) e decimais com vírgula.

`link` coletado é o link comum do anúncio (sem comissão). O canal marca os produtos pelo **YouTube Shopping** (cartões abaixo do vídeo); por isso os textos dizem "abaixo do vídeo".

## 3. Música (opcional)

Coloque um arquivo livre de direitos em `assets/musica.mp3` (Biblioteca de Áudio do YouTube é segura para monetização). O `montar.py` repete/corta na duração exata, com fade in/out, em `assets/trilha.m4a`. Sem música, o vídeo sai mudo.

## 4. Montar

```bash
cd /c/hfp/<nome>
python "<content>/.claude/skills/video-ofertas/montar.py" .
```

Baixa as fotos para `assets/pNN_K.*`, escreve `index.html` e `descricao.txt`. Não edite `index.html` à mão para mudar conteúdo: mude o JSON e rode de novo. Mudança de visual (cores, tamanhos, tempos) vai no `montar.py` para valer para todos os vídeos.

Padrão do canal **Alerta de Ofertas com Alê** (definido em 2026-10-07): vídeo de ~13 min, `intro_segundos` 40 (título + mosaico das fotos + frases: faixa de preço, comenta sua cidade, inscreva-se, links abaixo do vídeo), 30 s por produto, até 6 fotos, encerramento 5 s, **720p** (`"resolucao": "720p"`; o layout é desenhado em 1920x1080 e reduzido inteiro; o `--resolution` do HyperFrames não tem 720p), **sem música** (ela coloca no YouTube). Nº de produtos = (780 − 45) / 30 ≈ 25. Lint deixa 3 avisos benignos (imagens repetidas no mosaico, arquivo grande).

## 5. Verificar e renderizar

```bash
npx hyperframes lint                       # 0 errors obrigatório
npx hyperframes snapshot --at 2.5,<4+P*0.8>,<4+P*1.8>,<fim-0.5>
```

Abra `snapshots/contact-sheet.jpg` com Read: confira nome cortado, chips de specs em uma ou duas linhas, preço legível, foto sem distorção. Depois:

```bash
npx hyperframes render -o renders/final.mp4 --quality high
ffprobe -v error -show_entries format=duration:stream=codec_type,width,height -of compact renders/final.mp4
```

Confirme a resolução (1280x720 ou 1920x1080), duração = 9 + P × nº de produtos, e `codec_type=audio` se houver música. Para vídeos longos rode o render em background.

## 6. Entrega

Copie `renders/final.mp4` e `descricao.txt` para `Downloads` com nome descritivo e entregue com SendUserFile. Na resposta: duração, nº de produtos, o que foi verificado, e sugestão de título (tema + número + gancho, ex. "7 cozinhas completas com até 40% OFF").

## Ajustes comuns

| Pedido | Onde |
|---|---|
| mais/menos tempo por produto | `segundos_por_produto` no JSON |
| cores do canal | `#E8375A` (acento), `#0B8A55` (preço/Pix), `#FFF6E9` (fundo) no `montar.py` |
| textos de abertura/encerramento | bloco `#intro` / `#outro` no `montar.py` |
| preço maior | `.preco .int` no `montar.py` |
