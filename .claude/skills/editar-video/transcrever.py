"""Transcreve a fala de um vídeo com tempo por palavra (faster-whisper, local).

Uso:
    python transcrever.py <video.mp4> [saida.json] [--modelo small] [--idioma pt]

Gera um JSON [{"w": "palavra", "s": inicio, "e": fim}, ...] e imprime os
segmentos no terminal. Precisa de ffmpeg no PATH e `pip install faster-whisper`.
"""
import argparse
import json
import subprocess
import sys

import numpy as np
from faster_whisper import WhisperModel

ap = argparse.ArgumentParser()
ap.add_argument("video")
ap.add_argument("saida", nargs="?", default="words.json")
ap.add_argument("--modelo", default="small")
ap.add_argument("--idioma", default="pt")
args = ap.parse_args()

# O decode do próprio faster-whisper (PyAV) quebra em algumas versões do Windows
# ("unexpected keyword argument 'metadata_errors'"). Extrair PCM com ffmpeg evita isso.
pcm = subprocess.run(
    ["ffmpeg", "-v", "error", "-i", args.video, "-ac", "1", "-ar", "16000", "-f", "s16le", "-"],
    capture_output=True, check=True,
).stdout
audio = np.frombuffer(pcm, dtype=np.int16).astype(np.float32) / 32768

modelo = WhisperModel(args.modelo, device="cpu", compute_type="int8")
segmentos, _ = modelo.transcribe(audio, language=args.idioma, word_timestamps=True)

palavras = []
sys.stdout.reconfigure(encoding="utf-8")
for seg in segmentos:
    print(f"[{seg.start:.2f}-{seg.end:.2f}] {seg.text.strip()}")
    for w in seg.words:
        palavras.append({"w": w.word.strip(), "s": round(w.start, 2), "e": round(w.end, 2)})

with open(args.saida, "w", encoding="utf-8") as f:
    json.dump(palavras, f, ensure_ascii=False, indent=1)
print(f"{len(palavras)} palavras -> {args.saida}")
