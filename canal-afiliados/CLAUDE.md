# TOP5 BR — canal de rankings "Top 5" com links de afiliado

Canal de YouTube do João no formato **"Qual X comprar em 2026? Top 5"**: ranking do 5º ao 1º, narrado pelo João, editado automaticamente por esta pipeline e renderizado com HyperFrames nesta máquina. Monetização por links de afiliado (Shopee, Mercado Livre, Amazon); YouTube Shopping quando o canal entrar no Programa de Parcerias.

Não confundir com o canal da mãe (**Alerta de Ofertas com Alê**, raiz deste repositório): formato diferente, regras diferentes. Este projeto vive só em `canal-afiliados/`.

## Divisão de trabalho

| Quem | Faz |
|---|---|
| Claude | pesquisa demanda e comissão, escolhe os 5 produtos com fonte, escreve o roteiro, organiza imagens, sincroniza a narração e gera o projeto HyperFrames + descrição |
| João | aprova a categoria, salva fotos/vídeos dos anúncios, grava a narração, revisa e renderiza |

## Fluxo de um vídeo

```bash
npm run stage -- demand    <slug> "categoria"          # demanda no YouTube
npm run stage -- products  <slug>                      # valida products.json (ou --shopee "kw" com a Open API)
npm run stage -- script    <slug>                      # valida script.json → script.md + meta.json
# João grava o script.md
npm run stage -- assets    <slug>                      # imagens, recortes, Pixabay (people)
npm run stage -- narration <slug> caminho\audio.wav    # limpa, transcreve, corta "de novo", alinha
npm run stage -- timeline  <slug>                      # timeline.json + hyperframes/ + capítulos
cd projects\<slug>\hyperframes && npx hyperframes check --json && npx hyperframes render --quality delivery -o video.mp4
```

Cada etapa lê e grava em `projects/<slug>/`: dá para refazer uma etapa sem repetir as outras.

## Regras do canal (aprovadas)

1. **Formato:** abertura (`hook`) → produtos do 5º ao 1º, cada um com os blocos `a`–`h` → `summary` → `outro`.
   - a: abertura de posição com escalada (quinta colocação → quarta → bronze → prata → "grande campeão") + fabricante
   - b: a grande sacada · c: 3–4 recursos com uso real · d: "Mas por que ficou em Xº?" (fraqueza honesta, realidade BR: importação, idioma, preço)
   - e: "Ainda assim, se você…" (para quem é) · f: prova social (vendas + nota) · g: faixa de preço + onde comprar · h: CTA, nunca repetido
2. **Duração: 8 a 14 minutos** (1.120 a 1.960 palavras a ~140/min). O validador de `script` recusa fora disso; `--teste` só para projetos de teste.
3. **Números só com fonte.** Vendas, nota e preço vêm de `products.json` com `source`. Sem fonte, a frase não cita número. Nunca inventar.
4. **O #1 é o mais fácil de comprar no Brasil** (pronta-entrega): é o que mais converte.
5. **B-roll sempre com pessoas** (identificação). Fotos só do produto viram recorte e fundo. Pastas: `inbox/<produto>/` (produto), `inbox/<produto>/pessoas/` (mín. 3 por produto), `inbox/_geral/pessoas/`. Pixabay só na categoria *people*.
6. **CTA:** "link na descrição" até o YouTube Shopping liberar. A descrição sempre leva aviso de links de afiliado.
7. **Identidade própria:** nome provisório **TOP5 BR** (`BRAND` em `src/timeline/build.ts`). Inspirado no formato do canal Tech 5, sem copiar nome, marca ou thumbnails.
8. **Gravação:** errou, diga **"de novo"** e repita a frase inteira; a etapa `narration` corta a tentativa errada (registro em `audio/retakes.json`). Instruções visuais vão por escrito, nunca faladas na gravação.

## Direção visual aprovada: C · Holo Híbrido

Vidro escuro com borda holográfica menta → violeta e peças internas em relevo suave (glass + neomorfismo). Referência navegável: `design/direcao-visual.html`.

| Token | Valor |
|---|---|
| Destaque | `#5EF2B4` menta (preenchimento `#7DF7C4 → #39D79A`, texto sobre ele `#04241A`) |
| Segundo tom | `#9B8CFF` violeta |
| Painel | grafite `rgba(20,24,34,.62)` + `backdrop-filter: blur(34px)`, borda 2px em gradiente, raio 34px |
| Relevo | `linear-gradient(160deg,#1E2431,#161B25)` com sombra dupla |
| Fontes | Sora (títulos), Manrope, JetBrains Mono (números); arquivos locais via `@fontsource` |
| Texto mínimo | 28 px (legível no celular) |

Componentes (cenas em `src/timeline/hyperframes.ts`): selo de ranking, cartão do produto (recorte flutuando no pedestal), prova social (anel da nota enchendo + contador de vendas + destaques), preço, CTA com brilho, abertura e resumo com 5 cartões.

## SFX aprovado: Cristal

Senos e sinos de vidro, sintetizados em `src/sfx/cristal.js` (Chromium/OfflineAudioContext) e gravados em `sfx/cristal/*.wav`, pico −3 dBFS, tocados com `data-volume` ~0,2 (≈ −17 dB, abaixo da voz).

| Momento | Som | Tempo |
|---|---|---|
| Abertura | sopro + acorde | 0 s |
| Cartão do produto, preço | sopro | 0 s |
| 1º selo de recurso de cada produto | sino curto | 0,25 s |
| Prova social | crescente enquanto o anel enche + tiques do contador + acorde ao completar | anel de 0,4 a 1,65 s; acorde 1,68 s |
| CTA | duas notas + faíscas | pop 0,1 s; brilho 0,8 s |

## Estado atual (nov/2026)

- **Pipeline validada** no projeto de teste (`python tools/criar-teste.py --tts`): retakes cortados, alinhamento ~97%, `hyperframes check` sem erros.
- **Demanda medida** (busca pública do YouTube, pode variar entre execuções): smartwatch (saturado: 31 vídeos recentes, canal de 627 mil dominando), **mini PC**, **aspirador robô**, drone, scooter elétrica, teclado mecânico, fone bluetooth, **robô de estimação** (pouca oferta recente, mas 67% das views num só canal; o vídeo do Tech 5 tem 312 mil views com 17,7 mil inscritos).
- **Comissão:** as tabelas oficiais só aparecem no painel de afiliado logado. Em fontes públicas (divergentes), Casa/Decoração paga mais que Eletrônicos/Informática. Em eletrônicos o percentual é baixo, então pesa o preço. **Hipótese do 1º vídeo: aspirador robô**, a confirmar no painel.
- **Contas:** pendentes (Shopee Afiliados + Open API, Mercado Livre Afiliados, Pixabay, Amazon Associados, canal no YouTube). Chaves vão no `.env` (fora do git).
- **Dica herdada do repositório da mãe:** o Mercado Livre bloqueia a API pública e o curl; coleta de anúncios funciona pelo navegador embutido logado (`.claude/skills/video-ofertas/coleta_ml.js` na raiz do repo). Caminhos longos (OneDrive) quebram o render: mantenha o projeto em `D:\afiliado`.

## Próximos passos

1. Com as contas aprovadas: tabela comissão × demanda com fonte (prints do painel ou Open API Shopee) e escolha da categoria.
2. Escolher os 5 produtos (com fonte), escrever `script.json` de 8 a 14 min, gerar `script.md` para o João gravar.
3. Juntar imagens com pessoas, rodar `narration` e `timeline`, renderizar.
