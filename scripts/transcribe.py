#!/usr/bin/env python3
"""Transkrip vokal/nyanyian dari file audio (16k mono WAV) memakai faster-whisper.

Dipakai fitur .brataudio. Butuh: pip install faster-whisper
Model diunduh otomatis dari Hugging Face pada pemakaian pertama
(default 'base'; override dengan env NERO_WHISPER_MODEL, mis. 'tiny'/'small').

Output JSON: { language, duration, segments: [{start, end, text}, ...] }
Timestamp dalam detik.
"""
import argparse
import json
import os
import sys


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('audio')
    ap.add_argument('out')
    ap.add_argument('--model', default=os.environ.get('NERO_WHISPER_MODEL', 'base'))
    ap.add_argument('--lang', default='')
    args = ap.parse_args()

    try:
        from faster_whisper import WhisperModel
    except Exception as e:  # noqa: BLE001
        print(f'WHISPER_MISSING: {e}', file=sys.stderr)
        return 3

    model = WhisperModel(args.model, device='cpu', compute_type='int8')

    # Muat WAV 16k mono langsung via stdlib wave -> numpy. Ini menghindari
    # jalur decode PyAV faster-whisper yang bisa tidak kompatibel versi.
    audio_input = args.audio
    if args.audio.lower().endswith('.wav'):
        try:
            import wave
            import numpy as np
            with wave.open(args.audio, 'rb') as wf:
                frames = wf.readframes(wf.getnframes())
                audio_input = (np.frombuffer(frames, dtype=np.int16).astype(np.float32) / 32768.0)
        except Exception:
            audio_input = args.audio

    def collect(lang, use_vad):
        segs, info = model.transcribe(
            audio_input,
            beam_size=5,
            vad_filter=use_vad,
            vad_parameters={'threshold': 0.35},
            language=lang or None,
            condition_on_previous_text=False,
            word_timestamps=True,
        )
        out_segs = []
        for s in segs:
            if not (s.text and s.text.strip()):
                continue
            # Buang dugaan halusinasi di musik murni (probabilitas "bukan suara" tinggi).
            nsp = getattr(s, 'no_speech_prob', None)
            if nsp is not None and float(nsp) > 0.7:
                continue
            seg = {'start': float(s.start), 'end': float(s.end), 'text': ' '.join(s.text.split())}
            words = getattr(s, 'words', None) or []
            if words:
                seg['words'] = [
                    {'start': float(w.start), 'end': float(w.end), 'word': w.word}
                    for w in words
                ]
            out_segs.append(seg)
        return info, out_segs

    # Percobaan berlapis: VAD dulu (bersih dari musik), lalu tanpa VAD
    # (nyanyian berband sering ditolak VAD), lalu bahasa otomatis tanpa VAD.
    attempts = [(args.lang or None, True), (args.lang or None, False)]
    if args.lang:
        attempts.append((None, False))
    info = None
    seg_list = []
    best = None  # (cakupan_detik_terakhir, info, segmen)
    for lang_try, vad_try in attempts:
        info_try, seg_try = collect(lang_try, vad_try)
        cov = max((s['end'] for s in seg_try), default=0)
        print(f'attempt lang={lang_try} vad={vad_try}: {len(seg_try)} segmen, cakupan s/d {cov:.1f}s', file=sys.stderr)
        if best is None or cov > best[0]:
            best = (cov, info_try, seg_try)
        total_dur = float(getattr(info_try, 'duration', 0) or 0)
        # Cukup bila sudah menjangkau >=80% durasi; ekor sisanya wajarnya outro.
        if total_dur > 0 and cov >= 0.8 * total_dur:
            break
    if best is not None:
        info, seg_list = best[1], best[2]
    out = {
        'language': getattr(info, 'language', '') if info else '',
        'duration': float(getattr(info, 'duration', 0) or 0) if info else 0,
        'segments': seg_list,
    }
    with open(args.out, 'w', encoding='utf-8') as fh:
        json.dump(out, fh, ensure_ascii=False)
    return 0


if __name__ == '__main__':
    sys.exit(main())
