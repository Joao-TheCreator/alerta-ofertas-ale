---
name: editar-video
description: Edita vídeos de pessoa falando para a câmera (selfie, depoimento, Reels, Stories, Shorts, anúncio, aula curta) colocando legenda sincronizada palavra por palavra e elementos gráficos animados (card de produto, selo, seta, chamada para ação, número, lower-third) que entram no momento exato da fala. Transcreve localmente com Whisper e monta a edição em HyperFrames (HTML + GSAP, render em MP4 com o áudio original). Use quando o usuário mandar um vídeo e pedir "edita esse vídeo", "coloca legenda", "põe efeito", "faz um anúncio com esse vídeo", "sincroniza com a fala".
---

# Editar vídeo com fala sincronizada

Fluxo em 4 passos: **ver → transcrever → compor → renderizar**. A fala manda no tempo: todo elemento gráfico entra num segundo tirado da transcrição, nunca no chute.

## 0. Pré-requisitos (checar uma vez por sessão)

```bash
ffmpeg -version | head -1
node --version          # precisa >= 22
python -c "import faster_whisper"   # se falhar: python -m pip install faster-whisper
```

## 1. Ver o vídeo

```bash
ffprobe -v error -show_entries format=duration:stream=codec_type,width,height,r_frame_rate -of compact video.mp4
ffmpeg -v error -i video.mp4 -vf "fps=1,scale=240:-1,tile=5x2" -frames:v 1 -y folha.png
```

Abra `folha.png` com Read. Anote enquadramento (onde fica o rosto), gestos (mão apontando, objeto mostrado) e se há fundo livre para texto. Gesto é deixa para efeito.

## 2. Transcrever com tempo por palavra

```bash
python ".claude/skills/editar-video/transcrever.py" video.mp4 words.json
```

Usa o modelo `small` em português por padrão (`--modelo medium` se o áudio for ruim). Nunca use modelos `.en` em fala em português: eles traduzem em vez de transcrever.

Revise o texto: corrija grafia de marca, nome próprio e acento (o terminal do Windows pode mostrar `voc�`, mas o JSON sai certo em UTF-8). Os tempos ficam como estão.

## 3. Briefing (no máximo uma pergunta)

Pergunte de uma vez só o que faltar:

| Ponto | Padrão |
|---|---|
| Objetivo e marca | obrigatório perguntar |
| Conteúdo dos gráficos (produto, preço, dado, CTA) | obrigatório; nunca inventar dado real |
| Formato | o do vídeo; vertical sai em 1080×1920 |
| Paleta | da marca (identidade do canal); senão 2 cores + 1 acento |
| Legenda | sim, com destaque na palavra falada |


## 4. Compor no HyperFrames

Crie o projeto num **caminho curto** (o render falha no Windows com `ENAMETOOLONG` em caminhos longos como a pasta temporária ou o OneDrive):

```bash
mkdir -p /c/hfp && cd /c/hfp && npx -y hyperframes init <nome> --non-interactive
mkdir -p /c/hfp/<nome>/assets && cp video.mp4 /c/hfp/<nome>/assets/in.mp4
```

Escreva `index.html` com a ferramenta **Write** (heredoc no Bash quebra com aspas do HTML).

### Roteiro de beats a partir da fala

Antes de escrever código, liste os beats com os tempos do `words.json`:

```
0.2       selo/gancho no topo (antes da primeira palavra)
s(pal.X)  card ou gráfico entra quando a pessoa cita o assunto
s(gesto)  seta/destaque quando ela aponta ou mostra
fim-2s    chamada para ação
fim-1s    tudo parado (hold) para o último quadro
```

Legenda em blocos de 3 a 5 palavras, quebrando nas pausas (vírgula ou intervalo > 0,2 s entre palavras).

### Esqueleto (vertical 1080×1920)

```html
<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=1080, height=1920" />
    <script src="https://cdn.jsdelivr.net/npm/gsap@3.14.2/dist/gsap.min.js"></script>
    <style>
      * { margin: 0; padding: 0; box-sizing: border-box; }
      html, body { width: 1080px; height: 1920px; overflow: hidden; background: #000; }
      #root { position: relative; width: 100%; height: 100%; overflow: hidden;
        font-family: "Segoe UI", ui-sans-serif, system-ui, sans-serif; color: #fff; }
      #bg { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
      #shade-bot { position: absolute; left: 0; bottom: 0; width: 100%; height: 900px;
        background: linear-gradient(#00000000, #000000a0); }
      #legendas { position: absolute; left: 60px; top: 1180px; width: 860px; height: 220px; }
      .chunk { position: absolute; left: 0; top: 0; width: 100%; text-align: center; opacity: 0;
        font-size: 74px; font-weight: 900; line-height: 1.15;
        text-shadow: 0 4px 0 #000, 0 0 18px #000c; -webkit-text-stroke: 3px #000; paint-order: stroke fill; }
      .w { display: inline-block; margin: 0 8px; color: #fff; }
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="main" data-start="0" data-duration="DURACAO"
         data-width="1080" data-height="1920" data-fps="30">
      <video id="bg" class="clip" data-start="0" data-duration="DURACAO" data-track-index="0"
             data-has-audio="true" playsinline src="assets/in.mp4"></video>
      <div id="shade-bot"></div>
      <!-- elementos gráficos com ids únicos -->
      <div id="legendas">
        <div class="chunk" id="c1"><span class="w">Primeira</span><span class="w">frase</span></div>
      </div>
    </div>
    <script>
      window.__timelines = window.__timelines || {};
      const tl = gsap.timeline({ paused: true, defaults: { duration: 0.5, ease: "power3.out" } });

      // w = início de cada palavra (words.json); fim = quando o bloco some (99 = fica até o fim)
      const chunks = [
        { id: "#c1", w: [1.04, 1.64], fim: 3.05 },
      ];
      chunks.forEach((c) => {
        tl.fromTo(c.id, { opacity: 0, scale: 0.86 }, { opacity: 1, scale: 1, duration: 0.18, ease: "power2.out" }, c.w[0] - 0.04);
        const palavras = document.querySelectorAll(c.id + " .w");
        palavras.forEach((el, i) => {
          tl.set(el, { color: "#FFE14D" }, c.w[i]);
          tl.fromTo(el, { scale: 1.12 }, { scale: 1, duration: 0.2, ease: "power2.out", immediateRender: false }, c.w[i]);
          if (i < palavras.length - 1) tl.set(el, { color: "#fff" }, c.w[i + 1]);
        });
        if (c.fim < DURACAO) tl.set(c.id, { opacity: 0 }, c.fim);
      });

      // efeitos sincronizados: tl.fromTo("#card", {...}, {...}, <segundo da palavra>);

      window.__timelines["main"] = tl;
    </script>
  </body>
</html>
```

Para horizontal, troque 1080/1920 em **quatro lugares**: `viewport`, `html, body`, `data-width`, `data-height`.

### Regras que quebram o render

- Uma timeline só, `paused: true`, registrada em `window.__timelines["main"]` (mesmo id do `data-composition-id`). Nunca `play()`, nunca `repeat: -1` (use `repeat` com número).
- Proibido `Math.random`, `Date.now`, `setTimeout`, `requestAnimationFrame`.
- Vídeo com fala leva `data-has-audio="true"` e **sem** `muted`; assim o áudio original vai para o MP4.
- Segundo `fromTo` no mesmo elemento (pulso, bounce depois da entrada) leva `immediateRender: false`, senão sobrescreve o estado inicial do primeiro.
- Mova com `x`, `y`, `scale`, `rotation`; não anime `top/left/width/height`. Elemento animado precisa ser `display: block` ou `inline-block`.
- Não anime o `#bg` (ele tem `data-start`); para zoom no rosto, anime um wrapper.

### Zonas seguras (vertical)

Topo ~140 px e base ~400 px ficam cobertos pela interface das redes; a coluna direita (x > 940, y 800 a 1500) tem os ícones. Legenda entre y 1150 e 1400, CTA até y ~1520.

### Design

- Um elemento-herói por vez. Entradas de 0,4 a 0,8 s; `power3.out` padrão, `expo.out` para impacto, `back` só em tom lúdico (nunca em conteúdo de saúde ou institucional).
- Texto de corpo ≥ 40 px, legenda ~74 px, contraste alto.
- Sem emoji em texto renderizado; desenhe ícone em SVG inline.
- Logo real só se o usuário mandar o arquivo (vai em `assets/`).

## 5. Verificar e renderizar

```bash
cd /c/hfp/<nome>
npx hyperframes lint                                  # 0 errors obrigatório
npx hyperframes snapshot --at 0.8,<beat1>,<beat2>,<fim-0.2>
```

Abra `snapshots/contact-sheet.jpg` com Read e confira texto cortado, sobreposição com o rosto e zonas seguras. Corrija e repita.

```bash
npx hyperframes render -o renders/final.mp4 --quality high
ffprobe -v error -show_entries format=duration:stream=codec_type,width,height -of compact renders/final.mp4
```

Confirme que o ffprobe mostra `codec_type=audio`. Copie o MP4 para `Downloads` com nome descritivo e entregue com SendUserFile. Na resposta, diga o que foi verificado (lint, snapshots, render) e liste os beats com o segundo de cada um, para o usuário pedir ajuste fino ("seta 0,5 s antes").

## Ajustes comuns

| Pedido | O que mudar |
|---|---|
| "legenda maior/menor" | `font-size` do `.chunk` |
| "efeito entra antes" | posição (último argumento) do `fromTo` |
| "outra cor de destaque" | `#FFE14D` no `tl.set` das palavras |
| "tirar a legenda" | remover `#legendas` e o loop `chunks` |
| "cortar o começo" | `ffmpeg -ss <s> -i in.mp4 -c copy` antes e subtrair `<s>` dos tempos |
