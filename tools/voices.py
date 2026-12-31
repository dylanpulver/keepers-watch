#!/usr/bin/env python3
"""Makes every voice line and sound effect in assets/ from src/script.json with the ElevenLabs API.
Needs ELEVENLABS_API_KEY. Skips files that already exist; then loudness-normalizes with ffmpeg."""
import json, os, subprocess, sys, urllib.request, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
S = json.loads((ROOT / "src/script.json").read_text())
KEY = os.environ["ELEVENLABS_API_KEY"]
API = "https://api.elevenlabs.io/v1"


def post(path, body, out):
    req = urllib.request.Request(API + path, data=json.dumps(body).encode(),
                                 headers={"xi-api-key": KEY, "Content-Type": "application/json", "Accept": "audio/mpeg"})
    with urllib.request.urlopen(req, timeout=120) as r:
        raw = r.read()
    tmp = out.with_suffix(".raw.mp3")
    tmp.write_bytes(raw)
    # loudness-normalize so every captain and effect sits at the same level
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", str(tmp), "-af", "loudnorm=I=-18:TP=-2:LRA=11",
                    "-ar", "44100", "-b:a", "96k", str(out)], check=True)
    tmp.unlink()


def main(only=None):
    vdir, sdir = ROOT / "assets/voice", ROOT / "assets/sfx"
    vdir.mkdir(parents=True, exist_ok=True); sdir.mkdir(parents=True, exist_ok=True)
    chars = 0
    for who, lines in S["lines"].items():
        v = S["voices"][who]
        for key, text in lines.items():
            out = vdir / f"{who}_{key}.mp3"
            if out.exists() or (only and only not in ("voice", who)):
                continue
            post(f"/text-to-speech/{v['voice']}?output_format=mp3_44100_128", {
                "text": text, "model_id": S["model"],
                "voice_settings": {"stability": v["stability"], "similarity_boost": v["similarity"], "style": v["style"], "use_speaker_boost": True},
            }, out)
            chars += len(text)
            print("voice", out.name, len(text), flush=True)
    for key, fx in S["sfx"].items():
        out = sdir / f"{key}.mp3"
        if out.exists() or (only and only != "sfx"):
            continue
        body = {"text": fx["text"], "duration_seconds": fx["seconds"], "prompt_influence": 0.5}
        if fx.get("loop"):
            body["loop"] = True
        post("/sound-generation", body, out)
        print("sfx", out.name, flush=True)
    print("characters this run:", chars)


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else None)
