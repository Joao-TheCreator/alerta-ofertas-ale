"""Monta um vídeo de ofertas (HyperFrames, 1920x1080) a partir de produtos.json.

Uso:
    python montar.py <pasta-do-projeto>

A pasta precisa ter `produtos.json` (formato em SKILL.md). Opcional:
`assets/musica.mp3` (trilha; é cortada/repetida até a duração do vídeo com fade).

Gera na pasta:
    index.html       composição pronta para lint/snapshot/render
    assets/pNN.*     fotos baixadas (quando `img` é URL)
    assets/trilha.m4a  trilha ajustada (se houver musica.*)
    descricao.txt    texto da descrição do YouTube com os links na ordem do vídeo
"""
import html
import json
import shutil
import subprocess
import sys
import urllib.request
from pathlib import Path

OUTRO = 5.0

proj = Path(sys.argv[1]).resolve()
cfg = json.loads((proj / "produtos.json").read_text(encoding="utf-8"))
produtos = cfg["produtos"]
P = float(cfg.get("segundos_por_produto", 8))
INTRO = float(cfg.get("intro_segundos", 4))
MAX_FOTOS = int(cfg.get("max_fotos", 6))
# O layout é desenhado em 1920x1080 e reduzido inteiro para a resolução de saída.
W, H = {"1080p": (1920, 1080), "720p": (1280, 720)}[cfg.get("resolucao", "1080p")]
ESC = round(W / 1920, 6)
titulo = cfg.get("titulo", "Achadinhos do dia")
subtitulo = cfg.get("subtitulo", "")
canal = cfg.get("canal", "")
grupo_vip = cfg.get("grupo_vip", "")
total = len(produtos)
DUR = round(INTRO + P * total + OUTRO, 2)

assets = proj / "assets"
assets.mkdir(exist_ok=True)


def brl(v):
    s = f"{float(v):,.2f}"
    return s.replace(",", "X").replace(".", ",").replace("X", ".")


def esc(s):
    return html.escape(str(s), quote=True)


def baixar(url, i, k):
    ext = Path(url.split("?")[0]).suffix.lower()
    if ext not in (".jpg", ".jpeg", ".png", ".webp"):
        ext = ".jpg"
    dest = assets / f"p{i:02d}_{k}{ext}"
    if not dest.exists():
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=30) as r, open(dest, "wb") as f:
            shutil.copyfileobj(r, f)
    return f"assets/{dest.name}"


# ---------- slides de produto ----------
slides = []
n_imgs = []
capas = []
for i, p in enumerate(produtos, 1):
    imgs = p.get("imgs") or [p["img"]]
    imgs = [baixar(u, i, k) if u.startswith("http") else u for k, u in enumerate(imgs[:MAX_FOTOS], 1)]
    nome = p["nome"].strip()
    if len(nome) > 70:
        nome = nome[:67].rsplit(" ", 1)[0] + "..."
    preco = float(p["preco"])
    de = p.get("preco_de")
    desconto = round((1 - preco / float(de)) * 100) if de and float(de) > preco else 0
    reais, cents = brl(preco).split(",")

    extras = []
    if de and desconto:
        extras.append(f'<div class="de" id="s{i}-de">R$ {brl(de)}</div>')
    preco_html = (
        f'<div class="preco" id="s{i}-preco"><span class="rs">R$</span>'
        f'<span class="int">{reais}</span><span class="cent">,{cents}</span></div>'
    )
    info = []
    if p.get("preco_pix"):
        info.append(f'<div class="pix" id="s{i}-pix">R$ {brl(p["preco_pix"])} no Pix</div>')
    if p.get("parcelas"):
        info.append(f'<div class="parc" id="s{i}-parc">{esc(p["parcelas"])}</div>')
    if p.get("frete_gratis"):
        info.append(
            f'<div class="frete" id="s{i}-frete"><svg viewBox="0 0 24 24" width="38" height="38">'
            '<path fill="currentColor" d="M3 6h11v9H3zM14 9h4l3 3v3h-7zM6.5 19a2 2 0 1 1 0-4 2 2 0 0 1 0 4zm11 0a2 2 0 1 1 0-4 2 2 0 0 1 0 4z"/>'
            "</svg>Frete grátis</div>"
        )
    selo = f'<div class="selo" id="s{i}-selo">-{desconto}%</div>' if desconto else ""
    fotos = "".join(
        f'<img class="foto" id="s{i}-f{k}" src="{esc(u)}" alt="" />' for k, u in enumerate(imgs, 1)
    )
    specs = p.get("specs") or []
    specs_html = (
        f'<div class="specs" id="s{i}-specs">'
        + "".join(f'<div class="spec">{esc(s)}</div>' for s in specs[:4])
        + "</div>"
    ) if specs else ""
    destaque = (f'<div class="destaque" id="s{i}-dest">{esc(p["destaque"])}</div>'
                if p.get("destaque") else "")
    n_imgs.append(len(imgs))
    capas.append(imgs[0])

    slides.append(f"""
      <div class="slide" id="s{i}">
        <div class="foto-card" id="s{i}-card">
          <div class="kb" id="s{i}-kb">{fotos}</div>
          {selo}
        </div>
        <div class="texto">
          <div class="num" id="s{i}-num">{i:02d}<span>/{total:02d}</span></div>
          {destaque}
          <div class="nome" id="s{i}-nome">{esc(nome)}</div>
          {specs_html}
          {''.join(extras)}
          {preco_html}
          {''.join(info)}
          <div class="pill" id="s{i}-pill">Link nº {i} abaixo do vídeo</div>
        </div>
      </div>""")

# ---------- introdução longa: mosaico + frases ----------
precos = [float(p["preco"]) for p in produtos]
frases = cfg.get("intro_frases") or [
    f"{total} modelos, de R$ {brl(min(precos)).split(',')[0]} a R$ {brl(max(precos)).split(',')[0]}",
    "Do mais em conta ao mais sofisticado",
    "Comenta aí: de qual cidade você está assistindo?",
    "Inscreva-se e ative o sininho para não perder as próximas ofertas",
] + (["Grupo VIP de ofertas: o link está na descrição"] if grupo_vip else []) + [
    "Todos os links estão abaixo do vídeo, na mesma ordem",
    "Bora começar!",
]
longa = INTRO > 8
mosaico_html = frases_html = ""
if longa:
    cols = 8
    lista = (capas * ((cols * 4) // max(1, len(capas)) + 2))[: cols * 6]
    mosaico_html = '<div class="mosaico" id="mosaico">' + "".join(
        f'<div class="tile"><img src="{esc(u)}" alt="" /></div>' for u in lista) + "</div>"
    frases_html = "".join(f'<div class="frase" id="fr{k}">{esc(t)}</div>' for k, t in enumerate(frases))

# ---------- trilha ----------
musica = next((m for m in assets.glob("musica.*")), None)
audio_tag = ""
if musica:
    trilha = assets / "trilha.m4a"
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-stream_loop", "-1", "-i", str(musica), "-t", str(DUR),
         "-af", f"afade=t=in:d=1.5,afade=t=out:st={DUR - 3}:d=3,volume=0.7",
         "-c:a", "aac", "-b:a", "192k", str(trilha)],
        check=True,
    )
    audio_tag = (f'<audio id="musica" src="assets/trilha.m4a" data-start="0" '
                 f'data-duration="{DUR}" data-track-index="1" data-volume="1"></audio>')

vip_html = ('<div class="outro-vip" id="o-vip">Entre no Grupo VIP de ofertas: link abaixo do vídeo</div>'
            if grupo_vip else "")

# ---------- timeline ----------
js_slides = json.dumps([{"i": i, "t": round(INTRO + P * (i - 1), 2), "n": n_imgs[i - 1]}
                        for i in range(1, total + 1)])

doc = f"""<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width={W}, height={H}" />
    <script src="https://cdn.jsdelivr.net/npm/gsap@3.14.2/dist/gsap.min.js"></script>
    <style>
      * {{ margin: 0; padding: 0; box-sizing: border-box; }}
      html, body {{ width: {W}px; height: {H}px; overflow: hidden; background: #FFF6E9; }}
      #root {{ position: relative; width: 100%; height: 100%; overflow: hidden; color: #1E1B2E;
        font-family: system-ui, sans-serif; background: #FFF6E9; }}
      #palco {{ position: absolute; left: 0; top: 0; width: 1920px; height: 1080px; overflow: hidden;
        transform: scale({ESC}); transform-origin: 0 0; }}
      .fundo {{ position: absolute; inset: 0;
        background: radial-gradient(circle at 85% 15%, #FFD9C2 0, #FFF6E9 45%),
                    radial-gradient(circle at 10% 90%, #FFE7A8 0, transparent 40%); }}
      .cena {{ position: absolute; inset: 0; opacity: 0; display: flex; flex-direction: column;
        align-items: center; justify-content: center; text-align: center; }}
      .intro-tag {{ display: inline-block; background: #E8375A; color: #fff; font-weight: 800;
        font-size: 40px; padding: 14px 34px; border-radius: 999px; letter-spacing: 2px; }}
      .intro-titulo {{ display: block; font-size: 150px; font-weight: 900; line-height: 1; margin-top: 34px; }}
      .intro-sub {{ display: block; font-size: 64px; font-weight: 700; color: #E8375A; margin-top: 24px; }}
      .intro-cta {{ display: block; font-size: 46px; font-weight: 600; margin-top: 56px; color: #4A4560; }}

      .mosaico {{ position: absolute; left: -60px; top: 0; width: 2040px; display: grid;
        grid-template-columns: repeat(8, 1fr); gap: 22px; opacity: 0; }}
      .tile {{ background: #fff; border-radius: 26px; height: 236px; display: block; overflow: hidden;
        box-shadow: 0 10px 30px #1E1B2E18; }}
      .tile img {{ width: 100%; height: 100%; object-fit: contain; padding: 14px; display: block; }}
      .veu {{ position: absolute; inset: 0; opacity: 0;
        background: radial-gradient(ellipse at center, #FFF6E9F2 0, #FFF6E9D9 40%, #FFF6E980 100%); }}
      .frase {{ position: absolute; left: 160px; right: 160px; top: 430px; text-align: center; opacity: 0;
        font-size: 92px; font-weight: 900; line-height: 1.1; color: #1E1B2E; display: block; }}
      .slide {{ position: absolute; inset: 0; opacity: 0; display: flex; align-items: center;
        padding: 0 110px 90px; gap: 90px; }}
      .foto-card {{ position: relative; flex: 0 0 800px; height: 800px; background: #fff;
        border-radius: 48px; box-shadow: 0 30px 80px #1E1B2E22; overflow: hidden; display: block; }}
      .kb {{ position: absolute; inset: 40px; display: block; }}
      .kb .foto {{ position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain;
        display: block; opacity: 0; }}
      .selo {{ position: absolute; top: 34px; left: 34px; background: #E8375A; color: #fff;
        font-size: 58px; font-weight: 900; padding: 14px 30px; border-radius: 26px; display: block; }}
      .texto {{ flex: 1; display: flex; flex-direction: column; align-items: flex-start; }}
      .num {{ font-size: 54px; font-weight: 900; color: #E8375A; display: block; }}
      .num span {{ color: #B9B3C9; font-size: 40px; }}
      .destaque {{ display: block; margin-top: 14px; font-size: 34px; font-weight: 800; color: #E8375A;
        border: 3px solid #E8375A; border-radius: 999px; padding: 6px 24px; }}
      .specs {{ display: flex; flex-wrap: wrap; gap: 12px; margin-top: 22px; max-width: 860px; }}
      .spec {{ font-size: 30px; font-weight: 700; background: #fff; border: 2px solid #E9E2D6;
        border-radius: 14px; padding: 8px 18px; color: #3B3650; }}
      .pix {{ font-size: 46px; font-weight: 900; color: #fff; background: #0B8A55; border-radius: 16px;
        padding: 8px 22px; margin-top: 16px; display: block; }}
      .nome {{ font-size: 54px; font-weight: 800; line-height: 1.12; margin-top: 18px; display: -webkit-box;
        -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }}
      .de {{ font-size: 44px; color: #8A849B; text-decoration: line-through; margin-top: 26px; display: block; }}
      .preco {{ display: block; color: #0B8A55; font-weight: 900; line-height: 1; margin-top: 8px; }}
      .preco .rs {{ font-size: 60px; margin-right: 10px; }}
      .preco .int {{ font-size: 130px; }}
      .preco .cent {{ font-size: 70px; }}
      .parc {{ font-size: 42px; font-weight: 600; margin-top: 18px; display: block; color: #3B3650; }}
      .frete {{ font-size: 42px; font-weight: 800; color: #0B8A55; margin-top: 14px; display: flex;
        align-items: center; gap: 14px; }}
      .pill {{ display: block; margin-top: 30px; background: #1E1B2E; color: #fff; font-size: 38px;
        font-weight: 700; padding: 16px 34px; border-radius: 999px; }}

      .rodape {{ position: absolute; left: 0; right: 0; bottom: 0; height: 84px; background: #1E1B2E;
        color: #fff; display: flex; align-items: center; justify-content: space-between;
        padding: 0 60px; font-size: 34px; font-weight: 700; opacity: 0; }}
      .rodape b {{ color: #FFC94D; }}

      .outro-btn {{ display: inline-block; background: #E00; color: #fff; font-size: 72px; font-weight: 900;
        padding: 26px 70px; border-radius: 22px; margin-top: 40px; }}
      .outro-titulo {{ display: block; font-size: 110px; font-weight: 900; }}
      .outro-sub {{ display: block; font-size: 52px; font-weight: 700; margin-top: 50px; color: #4A4560; }}
      .outro-vip {{ display: inline-block; font-size: 46px; font-weight: 800; margin-top: 30px; color: #fff;
        background: #0B8A55; padding: 14px 40px; border-radius: 999px; opacity: 0; }}
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="main" data-start="0" data-duration="{DUR}"
         data-width="{W}" data-height="{H}" data-fps="30">
      <div id="palco">
      <div class="fundo"></div>

      {mosaico_html}
      <div class="veu" id="veu"></div>
      {frases_html}
      <div class="cena" id="intro">
        <div class="intro-tag" id="i-tag">OFERTAS DE HOJE</div>
        <div class="intro-titulo" id="i-tit">{esc(titulo)}</div>
        <div class="intro-sub" id="i-sub">{esc(subtitulo)}</div>
        <div class="intro-cta" id="i-cta">Comenta aí: de qual cidade você está assistindo?</div>
      </div>
      {''.join(slides)}

      <div class="cena" id="outro">
        <div class="outro-titulo" id="o-tit">Gostou das ofertas?</div>
        <div class="outro-btn" id="o-btn">INSCREVA-SE</div>
        <div class="outro-sub" id="o-sub">Todos os links estão abaixo do vídeo</div>
        {vip_html}
      </div>

      <div class="rodape" id="rodape">
        <div>{esc(canal)}</div>
        <div>Links <b>abaixo do vídeo</b> · preços sujeitos a alteração</div>
      </div>
      </div>
      {audio_tag}
    </div>
    <script>
      const DUR = {DUR}, P = {P}, INTRO = {INTRO};
      const tl = gsap.timeline({{ paused: true, defaults: {{ duration: 0.6, ease: "power3.out" }} }});

      // abertura
      tl.fromTo("#intro", {{ opacity: 0 }}, {{ opacity: 1, duration: 0.3 }}, 0);
      tl.fromTo("#i-tag", {{ y: -40, opacity: 0 }}, {{ y: 0, opacity: 1 }}, 0.2);
      tl.fromTo("#i-tit", {{ scale: 0.8, opacity: 0 }}, {{ scale: 1, opacity: 1, ease: "expo.out", duration: 0.8 }}, 0.4);
      tl.fromTo("#i-sub", {{ y: 30, opacity: 0 }}, {{ y: 0, opacity: 1 }}, 0.9);
      tl.fromTo("#i-cta", {{ y: 30, opacity: 0 }}, {{ y: 0, opacity: 1 }}, 1.5);
      const LONGA = {str(longa).lower()}, NF = {len(frases)};
      if (!LONGA) {{
        tl.to("#intro", {{ opacity: 0, duration: 0.4 }}, INTRO - 0.4);
      }} else {{
        // título 0-6 s; depois mosaico rolando por trás das frases até o fim da introdução
        tl.to("#intro", {{ opacity: 0, duration: 0.5 }}, 5.5);
        tl.fromTo("#mosaico", {{ opacity: 0 }}, {{ opacity: 1, duration: 1 }}, 5.5);
        tl.fromTo("#mosaico", {{ y: 0 }}, {{ y: -760, duration: INTRO - 5.5, ease: "none", immediateRender: false }}, 5.5);
        tl.fromTo("#veu", {{ opacity: 0 }}, {{ opacity: 1, duration: 1 }}, 5.5);
        const fatia = (INTRO - 6.5) / NF;
        for (let k = 0; k < NF; k++) {{
          const t0 = 6.2 + k * fatia;
          tl.fromTo("#fr" + k, {{ y: 50, opacity: 0, scale: 0.94 }}, {{ y: 0, opacity: 1, scale: 1, duration: 0.6 }}, t0);
          tl.to("#fr" + k, {{ y: -40, opacity: 0, duration: 0.4 }}, t0 + fatia - 0.45);
        }}
        tl.to(["#mosaico", "#veu"], {{ opacity: 0, duration: 0.5 }}, INTRO - 0.5);
      }}

      // rodapé fixo durante os produtos
      tl.fromTo("#rodape", {{ opacity: 0 }}, {{ opacity: 1, duration: 0.4 }}, INTRO);
      tl.to("#rodape", {{ opacity: 0, duration: 0.4 }}, DUR - {OUTRO});

      // produtos
      {js_slides}.forEach(({{ i, t, n }}) => {{
        const q = (s) => "#s" + i + s;
        const tem = (s) => document.querySelector(q(s));
        tl.fromTo(q(""), {{ opacity: 0 }}, {{ opacity: 1, duration: 0.35 }}, t);
        tl.fromTo(q("-card"), {{ x: -80, scale: 0.94 }}, {{ x: 0, scale: 1, duration: 0.7 }}, t);
        tl.fromTo(q("-kb"), {{ scale: 1 }}, {{ scale: 1.07, duration: P, ease: "none" }}, t);
        // mini-tour: fotos trocam em partes iguais do tempo do produto
        for (let k = 1; k <= n; k++) {{
          tl.fromTo(q("-f" + k), {{ opacity: 0 }}, {{ opacity: 1, duration: k === 1 ? 0.01 : 0.5 }}, t + (k - 1) * (P / n));
          if (k < n) tl.to(q("-f" + k), {{ opacity: 0, duration: 0.5 }}, t + k * (P / n));
        }}
        tl.fromTo(q("-num"), {{ y: 30, opacity: 0 }}, {{ y: 0, opacity: 1 }}, t + 0.2);
        if (tem("-dest")) tl.fromTo(q("-dest"), {{ x: -30, opacity: 0 }}, {{ x: 0, opacity: 1 }}, t + 0.3);
        tl.fromTo(q("-nome"), {{ y: 30, opacity: 0 }}, {{ y: 0, opacity: 1 }}, t + 0.35);
        if (tem("-specs")) tl.fromTo(q("-specs"), {{ y: 20, opacity: 0 }}, {{ y: 0, opacity: 1 }}, t + 0.6);
        if (tem("-de")) tl.fromTo(q("-de"), {{ opacity: 0 }}, {{ opacity: 1, duration: 0.4 }}, t + 0.7);
        tl.fromTo(q("-preco"), {{ scale: 1.25, opacity: 0, transformOrigin: "left center" }},
          {{ scale: 1, opacity: 1, ease: "expo.out", duration: 0.7 }}, t + 0.9);
        if (tem("-selo")) tl.fromTo(q("-selo"), {{ scale: 0, rotation: -12 }},
          {{ scale: 1, rotation: -6, ease: "expo.out", duration: 0.6 }}, t + 1.1);
        if (tem("-pix")) tl.fromTo(q("-pix"), {{ scale: 0.7, opacity: 0, transformOrigin: "left center" }},
          {{ scale: 1, opacity: 1, ease: "expo.out" }}, t + 1.2);
        if (tem("-parc")) tl.fromTo(q("-parc"), {{ x: 30, opacity: 0 }}, {{ x: 0, opacity: 1 }}, t + 1.3);
        if (tem("-frete")) tl.fromTo(q("-frete"), {{ x: 30, opacity: 0 }}, {{ x: 0, opacity: 1 }}, t + 1.45);
        tl.fromTo(q("-pill"), {{ y: 20, opacity: 0 }}, {{ y: 0, opacity: 1 }}, t + 1.8);
        tl.to(q(""), {{ opacity: 0, duration: 0.35 }}, t + P - 0.35);
      }});

      // encerramento
      const T0 = DUR - {OUTRO};
      tl.fromTo("#outro", {{ opacity: 0 }}, {{ opacity: 1, duration: 0.4 }}, T0);
      tl.fromTo("#o-tit", {{ y: 40, opacity: 0 }}, {{ y: 0, opacity: 1 }}, T0 + 0.2);
      tl.fromTo("#o-btn", {{ scale: 0.6, opacity: 0 }}, {{ scale: 1, opacity: 1, ease: "expo.out", duration: 0.7 }}, T0 + 0.6);
      tl.fromTo("#o-btn", {{ scale: 1 }}, {{ scale: 1.06, duration: 0.5, ease: "sine.inOut", yoyo: true, repeat: 3, immediateRender: false }}, T0 + 1.4);
      tl.fromTo("#o-sub", {{ y: 30, opacity: 0 }}, {{ y: 0, opacity: 1 }}, T0 + 1.2);
      if (document.querySelector("#o-vip")) tl.fromTo("#o-vip", {{ y: 30, opacity: 0 }}, {{ y: 0, opacity: 1 }}, T0 + 1.8);

      window.__timelines["main"] = tl;
    </script>
  </body>
</html>
"""
(proj / "index.html").write_text(doc, encoding="utf-8")

# ---------- descrição do YouTube ----------
linhas = [titulo + (f" — {subtitulo}" if subtitulo else ""), "",
          "Comenta aí de qual cidade você está assistindo! Inscreva-se e ative o sininho.", ""]
if grupo_vip:
    linhas += [f"GRUPO VIP DE OFERTAS (grátis): {grupo_vip}", ""]
linhas += [
          "PRODUTOS DO VÍDEO (na ordem):"]
for i, p in enumerate(produtos, 1):
    pix = f" (R$ {brl(p['preco_pix'])} no Pix)" if p.get("preco_pix") else ""
    linhas.append(f"{i:02d}. {p['nome'].strip()} — R$ {brl(p['preco'])}{pix}")
    if p.get("specs"):
        linhas.append("    " + " | ".join(p["specs"]))
    linhas.append(f"    {p.get('link', '(link de afiliado pendente)')}")
linhas += ["", "Preços e condições do dia da gravação, sujeitos a alteração.",
           "Este vídeo contém links de afiliado: ao comprar por eles, o canal recebe uma pequena comissão, sem custo extra para você.",
           "", "#achadinhos #ofertas #mercadolivre #promoção"]
(proj / "descricao.txt").write_text("\n".join(linhas), encoding="utf-8")

print(f"{W}x{H}, {total} produtos, duração {DUR}s -> index.html, descricao.txt" + (", trilha.m4a" if musica else " (sem música)"))
