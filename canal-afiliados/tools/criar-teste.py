"""Recria o projeto de teste projects/teste-pipeline/ (produtos FICTÍCIOS e imagens
sintéticas) para validar a pipeline sem dados reais.

uso:
  python tools/criar-teste.py            # products.json, script.json e imagens no inbox
  python tools/criar-teste.py --tts      # + narração por TTS com 2 erros e "de novo" (precisa de piper-tts)

Depois:
  npm run stage -- products teste-pipeline
  npm run stage -- script teste-pipeline --teste
  npm run stage -- assets teste-pipeline
  npm run stage -- narration teste-pipeline projects/teste-pipeline/narracao-teste.wav
  npm run stage -- timeline teste-pipeline
"""
import json, os, subprocess, sys, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = os.path.join(ROOT, "projects", "teste-pipeline")
os.makedirs(P, exist_ok=True)

NAMES = [(5, "alfa", "Robô Alfa", "AlfaBots"), (4, "beta", "Robô Beta", "BetaTech"), (3, "gama", "Robô Gama", "GamaLab"),
         (2, "delta", "Robô Delta", "DeltaAI"), (1, "omega", "Robô Ômega", "OmegaToys")]
products = []
for r, i, n, b in NAMES:
    k = r - 1
    products.append(dict(
        rank=r, id=i, name=n, brand=b, marketplace="shopee", affiliateUrl="", commissionPct=[9, 7, 10, 8, 6][k],
        priceMin=[1200, 3400, 4000, 4500, 1300][k], priceMax=[1500, 3800, 5000, 5000, 1700][k], readyStockBR=r in (1, 3, 4),
        sales={"value": [300000, 120000, 40000, 25000, 15000][k], "source": "TESTE - dado fictício"},
        rating={"value": [4.6, 4.7, 4.8, 4.6, 4.5][k], "source": "TESTE - dado fictício"},
        highlights=["Reconhece o seu rosto", "Mais de mil expressões", "Sensores de toque"],
        weakness="Preço mais alto que o campeão" if r > 1 else "Não tem assistente de voz",
        bestFor="Para quem quer um companheiro de mesa", imageUrls=[], videoUrls=[], pixabayQueries=["person desk robot", "people technology home"]))
json.dump({"category": "robô de teste", "products": products}, open(os.path.join(P, "products.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=2)

# imagens sintéticas do "produto" (simulam prints salvos dos anúncios)
for n, (r, pid, *_rest) in enumerate(NAMES, 1):
    d = os.path.join(P, "inbox", pid)
    os.makedirs(d, exist_ok=True)
    for k in (1, 2, 3):
        hue = (n * 70 + k * 20) % 360
        eye = f"0x{40 + n * 40:02x}ccff"
        vf = (f"hue=h={hue},drawbox=x=380:y=250:w=440:h=360:color=0x1d1d1f@1:t=fill,"
              f"drawbox=x=450:y=330:w=110:h=110:color={eye}@1:t=fill,drawbox=x=640:y=330:w=110:h=110:color={eye}@1:t=fill,"
              f"drawbox=x=420:y=610:w=360:h=60:color=0x444444@1:t=fill")
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", "color=c=0xf2f2f2:s=1200x900", "-vf", vf,
                        "-frames:v", "1", os.path.join(d, f"foto-{k}.jpg")], check=True)

# roteiro curto (3 a 5 min) — só passa no validador com --teste
P5 = {5: ("alfa", "Robô Alfa", "quinta colocação"), 4: ("beta", "Robô Beta", "quarta posição"), 3: ("gama", "Robô Gama", "medalha de bronze"),
      2: ("delta", "Robô Delta", "medalha de prata"), 1: ("omega", "Robô Ômega", "primeiro lugar")}
segs = [dict(id="hook", kind="hook", rank=None, productId=None, text="E se eu te dissesse que já existem robôs que reconhecem seu rosto e conversam com você? Neste vídeo de teste eu reuni cinco robôs fictícios para validar a nossa pipeline de edição, do roteiro até a timeline. Se algum te interessar, deixa salvo no carrinho para ser avisado quando o preço cair. Abrindo o ranking na quinta colocação, temos o Robô Alfa.")]
ctas = ["Clica no link da descrição e confere o preço de hoje.", "Toca no link aqui embaixo e vê se a oferta ainda está ativa.",
        "Se te interessou, o link está na descrição, aproveita antes que o preço suba.", "Confere agora no link da descrição se ainda dá tempo de pegar esse valor.",
        "Toca no link da descrição e garante o seu enquanto está disponível."]
for r in [5, 4, 3, 2, 1]:
    pid, name, pos = P5[r]
    t = {"a": f"Na {pos}, temos o {name}, um companheiro de mesa feito para testar a nossa edição." if r != 1 else f"E o grande campeão, em {pos}, é o {name}.",
         "b": f"A grande sacada do {name} é reagir ao toque e mudar de humor durante o dia.",
         "c": "Ele reconhece o seu rosto, tem mais de mil expressões diferentes e sensores de toque espalhados pelo corpo.",
         "d": f"Mas por que ele ficou em {r}º lugar? Porque o preço é mais alto do que o do campeão e ele depende de importação." if r != 1 else "Ele não tem assistente de voz, mas compensa no carisma e no preço.",
         "e": "Ainda assim, se você quer um companheiro de mesa divertido, ele vale a pena.",
         "f": "São dados fictícios de teste, com milhares de vendas e nota alta, só para validar a cena.",
         "g": "Neste teste, a faixa de preço aparece no cartão ao lado.",
         "h": ctas[5 - r]}
    for b in "abcdefgh":
        segs.append(dict(id=f"{r}{b}", kind=b, rank=r, productId=pid, text=t[b]))
segs.append(dict(id="summary", kind="summary", rank=None, productId=None, text="Resumindo: o Alfa é o mais criativo, o Beta é portátil, o Gama é o mais ágil, o Delta é o mais inteligente, e o Ômega vence pelo carisma e pelo custo-benefício."))
segs.append(dict(id="outro", kind="outro", rank=None, productId=None, text="Os links estão na descrição. Comenta aí qual deles você colocaria na sua mesa. Até o próximo vídeo!"))
json.dump({"title": "Qual ROBÔ DE TESTE Comprar em 2026? Top 5 (vídeo de validação)", "segments": segs},
          open(os.path.join(P, "script.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=2)
print("✔ projects/teste-pipeline: products.json, script.json, inbox/")

if "--tts" in sys.argv:
    # narração sintética com dois erros seguidos de "de novo" (testa o corte de retakes)
    vdir = os.path.join(ROOT, "scratch", "voice")
    os.makedirs(vdir, exist_ok=True)
    model = os.path.join(vdir, "pt_BR-faber-medium.onnx")
    for ext in ("onnx", "onnx.json"):
        f = os.path.join(vdir, f"pt_BR-faber-medium.{ext}")
        if not os.path.exists(f):
            urllib.request.urlretrieve(f"https://huggingface.co/rhasspy/piper-voices/resolve/main/pt/pt_BR/faber/medium/pt_BR-faber-medium.{ext}", f)
    parts = os.path.join(vdir, "parts")
    os.makedirs(parts, exist_ok=True)
    sil = os.path.join(parts, "sil.wav")
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", "anullsrc=r=22050:cl=mono", "-t", "0.4", sil], check=True)
    mistakes = {"5c": "Ele reconhece o seu rosto, tem mais de cem cores. De novo.", "2d": "Mas por que ele ficou em segundo, porque o preço é baixo. De novo."}
    lines = []
    def say(text, f):
        subprocess.run([sys.executable, "-m", "piper", "-m", model, "-f", f, "--length-scale", "0.92"], input=text.encode(), check=True, capture_output=True)
        lines.append(f"file '{f}'\nfile '{sil}'\n")
    for i, s in enumerate(segs):
        if s["id"] in mistakes:
            say(mistakes[s["id"]], os.path.join(parts, f"{i:03d}m.wav"))
        say(s["text"], os.path.join(parts, f"{i:03d}.wav"))
    lst = os.path.join(parts, "list.txt")
    open(lst, "w").write("".join(lines))
    out = os.path.join(P, "narracao-teste.wav")
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", lst, "-ar", "22050", "-ac", "1", out], check=True)
    print(f"✔ {out}")
