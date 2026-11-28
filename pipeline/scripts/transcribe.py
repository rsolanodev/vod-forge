#!/usr/bin/env python3
"""
Word-level transcription helper for vod-forge using faster-whisper.
Decodes audio to 16 kHz mono PCM via FFmpeg directly into a NumPy float32 array,
avoiding PyAV version incompatibilities and supporting any FFmpeg-readable container.

Usage:
  python pipeline/scripts/transcribe.py --input video.mp4 --output transcript.json --model base [--language es] [--device auto]
"""

import argparse
import json
import subprocess
import sys
from pathlib import Path


def decode_audio_ffmpeg(input_path: str, sample_rate: int = 16000):
    import numpy as np

    cmd = [
        "ffmpeg",
        "-nostdin",
        "-threads",
        "0",
        "-i",
        input_path,
        "-f",
        "s16le",
        "-ac",
        "1",
        "-acodec",
        "pcm_s16le",
        "-ar",
        str(sample_rate),
        "-",
    ]
    proc = subprocess.run(cmd, capture_output=True, check=False)
    if proc.returncode != 0:
        err = proc.stderr.decode("utf-8", errors="replace")
        raise RuntimeError(f"FFmpeg audio decode failed:\n{err}")

    return np.frombuffer(proc.stdout, np.int16).flatten().astype(np.float32) / 32768.0


def main() -> int:
    parser = argparse.ArgumentParser(description="Transcribe audio with word-level timestamps.")
    parser.add_argument("--input", required=True, help="Path to input video or audio file")
    parser.add_argument("--output", required=True, help="Path to output JSON file")
    parser.add_argument("--model", default="small", help="Whisper model size (tiny, base, small, medium, large-v3)")
    parser.add_argument("--language", default=None, help="Optional ISO language code (e.g. es, en)")
    parser.add_argument("--device", default="auto", choices=["auto", "cpu", "cuda"], help="Compute device")
    args = parser.parse_args()

    try:
        from faster_whisper import WhisperModel
    except ImportError:
        sys.stderr.write(
            "faster-whisper is not installed. Install it with: pip install faster-whisper\n"
        )
        return 2

    device = args.device
    compute_type = "int8" if device in ("cpu", "auto") else "float16"

    if device == "auto":
        try:
            import ctranslate2

            if ctranslate2.get_cuda_device_count() > 0:
                device = "cuda"
                compute_type = "float16"
            else:
                device = "cpu"
                compute_type = "int8"
        except Exception:
            device = "cpu"
            compute_type = "int8"

    audio = decode_audio_ffmpeg(args.input, sample_rate=16000)

    def run_transcription(dev: str, ctype: str):
        model = WhisperModel(args.model, device=dev, compute_type=ctype)
        segments_iter, info_obj = model.transcribe(
            audio,
            language=args.language,
            word_timestamps=True,
            vad_filter=True,
            vad_parameters={"min_silence_duration_ms": 400},
        )
        extracted_words = []
        for segment in segments_iter:
            if not segment.words:
                continue
            for w in segment.words:
                cleaned = (w.word or "").strip()
                if not cleaned:
                    continue
                start = max(0.0, float(w.start))
                end = max(start + 0.04, float(w.end))
                extracted_words.append(
                    {
                        "word": cleaned,
                        "startSec": round(start, 3),
                        "endSec": round(end, 3),
                        "confidence": round(float(getattr(w, "probability", 1.0)), 3),
                    }
                )
        return extracted_words, info_obj

    attempts = (
        [(device, compute_type), (device, "int8"), ("cpu", "int8"), ("cpu", "float32")]
        if device == "cuda"
        else [("cpu", "int8"), ("cpu", "float32")]
    )
    words = None
    info = None
    last_err = None
    for dev, ctype in attempts:
        try:
            words, info = run_transcription(dev, ctype)
            break
        except Exception as exc:
            last_err = exc
            sys.stderr.write(f"[transcribe] Backend ({dev}/{ctype}) failed ({exc}); trying fallback...\n")
    if words is None or info is None:
        raise RuntimeError(f"Could not transcribe audio with faster-whisper: {last_err}")

    payload = {
        "language": getattr(info, "language", args.language or "unknown"),
        "words": words,
    }

    output_path = Path(args.output)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
