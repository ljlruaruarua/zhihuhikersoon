"""
本地转写：ffmpeg 解码 → numpy 数组 → faster-whisper。
绕开 PyAV 的版本冲突，不依赖 av 的任何参数。

用法：
  python whisper_local.py <音频或视频文件> [模型=tiny|base|small] [输出txt路径]
"""
import os
import sys
import time
import wave
import subprocess

os.environ.setdefault("HF_ENDPOINT", "https://hf-mirror.com")
os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")

FFMPEG = os.environ.get(
    "FFMPEG_PATH",
    os.path.join(os.path.expanduser("~"), ".dsh", "tools", "ffmpeg", "ffmpeg.exe"),
)

src = sys.argv[1]
model_size = sys.argv[2] if len(sys.argv) > 2 else "base"
out_txt = sys.argv[3] if len(sys.argv) > 3 else src.rsplit(".", 1)[0] + ".local.txt"
prompt = sys.argv[4] if len(sys.argv) > 4 else None

wav = src.rsplit(".", 1)[0] + ".16k.wav"
t0 = time.time()
print(f"[1] ffmpeg 转 16k 单声道 …", flush=True)
subprocess.run(
    [FFMPEG, "-y", "-i", src, "-ar", "16000", "-ac", "1", "-f", "wav", wav],
    check=True,
    stdout=subprocess.DEVNULL,
    stderr=subprocess.DEVNULL,
)
print(f"    完成 {time.time()-t0:.1f}s", flush=True)

import numpy as np

with wave.open(wav, "rb") as w:
    n = w.getnframes()
    raw = w.readframes(n)
    sr = w.getframerate()

audio = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
print(f"[2] 音频 {len(audio)/sr:.0f}s，加载模型 {model_size} …", flush=True)

from faster_whisper import WhisperModel

model = WhisperModel(model_size, device="cpu", compute_type="int8", cpu_threads=1, num_workers=1, download_root=os.path.join(os.path.expanduser("~"), ".cache", "faster-whisper"))
print(f"    模型就绪 {time.time()-t0:.1f}s", flush=True)

t1 = time.time()
segments, info = model.transcribe(audio, language="zh", vad_filter=True, beam_size=1, condition_on_previous_text=False, initial_prompt=prompt)

lines = []
for s in segments:
    m, sec = int(s.start) // 60, int(s.start) % 60
    lines.append(f"[{m:02d}:{sec:02d}] {s.text.strip()}")
    if len(lines) % 30 == 0:
        print(f"    …{len(lines)} 句 / {s.start:.0f}s 音频", flush=True)

text = "\n".join(lines)
with open(out_txt, "w", encoding="utf-8") as f:
    f.write(text)

try:
    os.remove(wav)
except OSError:
    pass

print(f"[3] 完成：{len(lines)} 句，耗时 {time.time()-t1:.0f}s（音频 {len(audio)/sr:.0f}s）", flush=True)
print("--- 前 300 字 ---", flush=True)
print(text[:300], flush=True)
print("OUT=" + out_txt, flush=True)
