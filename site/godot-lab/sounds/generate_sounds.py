#!/usr/bin/env python3
"""Regenerate the Godot lab's sound effects as small WAV files.

The WAVs are binary, so they are not committed through the text-only GitHub
push tool — run this script (needs Python + numpy) to recreate them.
Sounds: cannon boom, whoosh, landing thud, win chime, UI click.
All synthesised: no external audio files, no copyright issues.
"""
import os
import pathlib
import wave

import numpy as np

SR = 22050
out = str(pathlib.Path(__file__).resolve().parent)


def save(name, data):
    data = np.clip(data, -1, 1)
    pcm = (data * 32767).astype(np.int16)
    path = os.path.join(out, name)
    with wave.open(path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())
    print(name, round(len(pcm) / SR, 2), "s", os.path.getsize(path), "bytes")


rng = np.random.default_rng(7)
# boom: low sine thump + noise burst, 0.6 s
t = np.arange(int(0.6 * SR)) / SR
boom = np.sin(2 * np.pi * 55 * t) * np.exp(-6 * t) * 0.9 + rng.normal(0, 1, len(t)) * np.exp(-14 * t) * 0.7
save("boom.wav", boom)
# whoosh: noise with rising-then-falling envelope, smoothed, 0.45 s
t = np.arange(int(0.45 * SR)) / SR
noise = rng.normal(0, 1, len(t))
k = np.ones(40) / 40
noise = np.convolve(noise, k, mode="same")
whoosh = noise * np.sin(np.pi * np.clip(t / 0.45, 0, 1)) ** 1.5 * 0.8
save("whoosh.wav", whoosh)
# thud: 90 Hz decay + short noise, 0.3 s
t = np.arange(int(0.3 * SR)) / SR
thud = np.sin(2 * np.pi * 90 * t) * np.exp(-18 * t) * 0.9 + rng.normal(0, 1, len(t)) * np.exp(-40 * t) * 0.4
save("thud.wav", thud)
# chime: E5 G5 B5 E6 arpeggio, 1.0 s
t = np.arange(int(1.0 * SR)) / SR
chime = np.zeros_like(t)
for i, f in enumerate([659.25, 783.99, 987.77, 1318.51]):
    start = i * 0.12
    env = np.where(t >= start, np.exp(-4 * (t - start)), 0)
    chime += np.sin(2 * np.pi * f * t) * env * 0.45
save("chime.wav", chime)
# click: short 1200 Hz blip, 0.07 s
t = np.arange(int(0.07 * SR)) / SR
save("click.wav", np.sin(2 * np.pi * 1200 * t) * np.exp(-60 * t) * 0.6)
