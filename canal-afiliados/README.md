# canal-afiliados — pipeline "Top 5 produtos"

Pipeline do canal **TOP5 BR**: vídeos "Qual X comprar em 2026? Top 5" com links de afiliado.
Contexto completo, regras do canal e decisões aprovadas: [`CLAUDE.md`](CLAUDE.md).

```
demanda → produtos → roteiro → (você grava) → assets → narração → timeline → HyperFrames
```

## Instalação no Windows (uma vez)

1. **Node.js 22+** e **Python 3.11+** (marque "Add to PATH" no instalador).
2. **FFmpeg** no PATH (`winget install Gyan.FFmpeg`). Teste: `ffmpeg -version` e `ffprobe -version`.
3. No terminal, dentro de `D:\afiliado\canal-afiliados`:

```bash
npm install
```

```bash
npx playwright install chromium
```

```bash
pip install faster-whisper
```

4. Copie `.env.example` para `.env` e preencha as chaves que tiver. Se o Python do Windows se chamar `py`, coloque `PYTHON=py`.
5. Teste tudo com o projeto fictício:

```bash
python tools/criar-teste.py
```

```bash
npm run stage -- script teste-pipeline --teste
```

```bash
npm run stage -- assets teste-pipeline
```

Para testar também a narração, rode `pip install piper-tts` e `python tools/criar-teste.py --tts`, depois `npm run stage -- narration teste-pipeline projects/teste-pipeline/narracao-teste.wav` e `npm run stage -- timeline teste-pipeline`.

Com GPU NVIDIA, use o modelo `large-v3` na narração (mais preciso): `npm run stage -- narration <slug> audio.wav large-v3`.

## Chaves (`.env`)

| Variável | Para quê | Sem ela |
|---|---|---|
| `PIXABAY_API_KEY` | b-roll com pessoas | só as imagens que você salvar |
| `SHOPEE_APP_ID` / `SHOPEE_APP_SECRET` | produtos + comissão + link de afiliado | `products.json` preenchido à mão |
| `YOUTUBE_API_KEY` | demanda estável via API | usa a busca pública do YouTube |
| `PYTHON` | executável com faster-whisper | `python` (Windows) / `python3` |
| `CHROMIUM_PATH` | Chromium específico para gerar os SFX | Chromium do Playwright |

## Etapas

```bash
npm run stage -- demand    <slug> "aspirador robô" "mini pc"
npm run stage -- products  <slug> [--shopee "palavra-chave"]
npm run stage -- script    <slug> [--teste]
npm run stage -- assets    <slug>
npm run stage -- narration <slug> caminho\da\narracao.wav [small|medium|large-v3]
npm run stage -- timeline  <slug>
```

| Etapa | Gera | Regras que valida |
|---|---|---|
| demand | `demand.json` | vídeos acima da média, vários canais com hit, canal pequeno com vídeo grande, oferta recente, concentração num canal |
| products | `products.json` validado | 5 produtos, números com fonte, #1 com pronta-entrega no BR |
| script | `script.md`, `meta.json` | estrutura a–h, 8 a 14 min, CTA sem repetir, sem emoji na fala |
| assets | `assets/manifest.json` | mínimo de 3 cenas com pessoas por produto |
| narration | `alignment.json`, `audio/retakes.json` | corta "de novo", avisa se fora de 8–14 min |
| timeline | `timeline.json`, `hyperframes/`, `meta.json` com capítulos | b-roll só com pessoas |

### Pastas de imagens

| Pasta | O que vai | Uso no vídeo |
|---|---|---|
| `projects/<slug>/inbox/<produto>/` | fotos e vídeos só do produto | recorte flutuando, fundos desfocados |
| `projects/<slug>/inbox/<produto>/pessoas/` | pessoas usando o produto | b-roll do produto (mín. 3) |
| `projects/<slug>/inbox/_geral/pessoas/` | pessoas no contexto da categoria | b-roll de apoio |

### Gravação

Leia o `script.md` em tom de conversa. Os marcadores `[#5a]` viram cortes: uma pausa curta neles ajuda. Errou? Diga **"de novo"** e repita a frase inteira. WAV ou M4A, sem música.

### Render

```bash
cd projects\<slug>\hyperframes
```

```bash
npx hyperframes check --json
```

```bash
npx hyperframes render --quality delivery -o video.mp4
```

## Estrutura

```
src/
  types.ts        contrato entre etapas (zod)
  demand/         YouTube (página pública ou Data API)
  products/       validação + Open API Shopee
  script/         validador do roteiro, script.md, meta.json
  assets/         inbox, pessoas, Pixabay, recorte de fundo
  narration/      ffmpeg + Whisper + "de novo" + alinhamento
  timeline/       build.ts (cenas) e hyperframes.ts (direção C + SFX)
  sfx/            pacote Cristal (síntese → WAV)
tools/            transcribe.py, criar-teste.py
design/           direcao-visual.html (direções e SFX aprovados)
projects/<slug>/  um vídeo por pasta (mídia fica fora do git)
```
