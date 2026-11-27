#!/usr/bin/env python3
"""
Word-level transcription helper for vod-forge using faster-whisper.

Usage:
  python pipeline/scripts/transcribe.py --input video.mp4 --output transcript.json --model small [--language es] [--device auto]
"""

import argparse
import json
import sys
from pathlib import Path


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

    compute_type = "int8" if args.device == "cpu" else "default"
    model = WhisperModel(args.model, device=args.device, compute_type=compute_type)

    segments, info = model.transcribe(
        args.input,
        language=args.language,
        word_timestamps=True,
        vad_filter=True,
        vad_parameters={"min_silence_duration_ms": 400},
    )

    words = []
    for segment in segments:
        if not segment.words:
            continue
        for w in segment.words:
            cleaned = (w.word or "").strip()
            if not cleaned:
                continue
            start = max(0.0, float(w.start))
            end = max(start + 0.04, float(w.end))
            words.append(
                {
                    "word": cleaned,
                    "startSec": round(start, 3),
                    "endSec": round(end, 3),
                    "confidence": round(float(getattr(w, "probability", 1.0)), 3),
                }
            )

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
