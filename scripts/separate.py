#!/usr/bin/env python3
"""Pisahkan vokal dari musik memakai UVR MDX-NET (sherpa-onnx, CPU).

Dipakai .brataudio agar transkrip hanya mendengar nyanyian, bukan band penuh.
Butuh: pip install sherpa-onnx
Model UVR_MDXNET_9482.onnx diunduh otomatis pada pemakaian pertama ke
~/.cache/nero-uvr (override: env NERO_UVR_MODEL_PATH ke file .onnx lokal).

Input : WAV stereo 44100 Hz
Output: WAV stereo 44100 Hz berisi vokal saja
"""
import os
import sys
import urllib.request
import wave

import numpy as np

MODEL_URL = 'https://github.com/k2-fsa/sherpa-onnx/releases/download/source-separation-models/UVR_MDXNET_9482.onnx'
MODEL_NAME = 'UVR_MDXNET_9482.onnx'


def ensure_model():
    direct = os.environ.get('NERO_UVR_MODEL_PATH', '')
    if direct and os.path.isfile(direct):
        return direct
    cache = os.environ.get('NERO_UVR_CACHE') or os.path.join(os.path.expanduser('~'), '.cache', 'nero-uvr')
    os.makedirs(cache, exist_ok=True)
    path = os.path.join(cache, MODEL_NAME)
    if not os.path.isfile(path) or os.path.getsize(path) < 1024 * 1024:
        print(f'downloading UVR model -> {path}', file=sys.stderr)
        urllib.request.urlretrieve(MODEL_URL, path)
    return path


def load_wav_stereo(path):
    with wave.open(path, 'rb') as wf:
        ch = wf.getnchannels()
        sr = wf.getframerate()
        frames = wf.readframes(wf.getnframes())
    x = np.frombuffer(frames, dtype=np.int16).astype(np.float32) / 32768.0
    if ch == 1:
        x = np.stack([x, x], axis=0)
    else:
        x = x.reshape(-1, ch).T[:2]
    return np.ascontiguousarray(x), sr


def save_wav_stereo(path, samples, sr):
    x = np.clip(samples, -1.0, 1.0)
    pcm = (x * 32767.0).astype(np.int16)
    interleaved = pcm.T.reshape(-1)
    with wave.open(path, 'wb') as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(interleaved.tobytes())


def main():
    if len(sys.argv) != 3:
        print('usage: separate.py <input.wav> <vocals.wav>', file=sys.stderr)
        return 2
    try:
        import sherpa_onnx
    except Exception as e:  # noqa: BLE001
        print(f'VOCAL_SEP_MISSING: {e}', file=sys.stderr)
        return 4

    try:
        model_path = ensure_model()
    except Exception as e:  # noqa: BLE001
        print(f'MODEL_DOWNLOAD_FAILED: {e}', file=sys.stderr)
        return 5

    config = sherpa_onnx.OfflineSourceSeparationConfig(
        model=sherpa_onnx.OfflineSourceSeparationModelConfig(
            uvr=sherpa_onnx.OfflineSourceSeparationUvrModelConfig(model=model_path),
            num_threads=4,
            debug=False,
            provider='cpu',
        )
    )
    if not config.validate():
        print('MODEL_INVALID: config sherpa-onnx tidak valid', file=sys.stderr)
        return 6

    separator = sherpa_onnx.OfflineSourceSeparation(config)
    samples, sr = load_wav_stereo(sys.argv[1])
    if sr != 44100:
        print(f'SAMPLE_RATE: dapat {sr}, butuh 44100', file=sys.stderr)
        return 7
    output = separator.process(sample_rate=sr, samples=samples)
    vocals = np.asarray(output.stems[0].data, dtype=np.float32)
    save_wav_stereo(sys.argv[2], vocals, int(output.sample_rate))
    return 0


if __name__ == '__main__':
    sys.exit(main())
