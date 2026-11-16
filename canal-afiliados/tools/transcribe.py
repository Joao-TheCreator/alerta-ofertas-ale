"""Transcreve a narração com timestamps por palavra (faster-whisper).
uso: python tools/transcribe.py <audio.wav> <saida.json> [modelo]
modelo padrão: small (CPU). Com GPU use large-v3 (mais preciso)."""
import json, subprocess, sys
import numpy as np
from faster_whisper import WhisperModel

audio, out = sys.argv[1], sys.argv[2]
model_name = sys.argv[3] if len(sys.argv) > 3 else "small"
model = WhisperModel(model_name, device="auto", compute_type="auto")
# decodifica com ffmpeg (evita incompatibilidades do PyAV) → mono 16 kHz float32
pcm = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", audio, "-f", "s16le", "-ac", "1", "-ar", "16000", "-"],
                     capture_output=True, check=True).stdout
samples = np.frombuffer(pcm, np.int16).astype(np.float32) / 32768.0
segments, info = model.transcribe(samples, language="pt", word_timestamps=True, vad_filter=True,
                                  condition_on_previous_text=False, beam_size=5)
words = [{"w": w.word.strip(), "start": round(w.start, 3), "end": round(w.end, 3)}
         for s in segments for w in (s.words or [])]
with open(out, "w", encoding="utf-8") as f:
    json.dump({"duration": round(info.duration, 3), "words": words}, f, ensure_ascii=False)
print(f"{len(words)} palavras, {info.duration:.1f}s")
