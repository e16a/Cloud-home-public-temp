#!/usr/bin/env python3
"""Optional local audio preparation. The public source tree contains no recording."""
import argparse
import hashlib
from pathlib import Path
import shutil
import subprocess
import tempfile
import urllib.request

SOURCE = "https://incompetech.com/music/royalty-free/mp3-royaltyfree/Silent%20Night.mp3"
SOURCE_SHA256 = "4303f2a73ffd4e872503eb0898f62d7d0b9f1f15c783fcb3495e01c7383b6c00"
ATTRIBUTION = """Silent Night — piano instrumental
Kevin MacLeod (incompetech.com)
ISRC: USUAN1100075
Licensed under Creative Commons: By Attribution 4.0 License
https://creativecommons.org/licenses/by/4.0/
Source: https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1100075
Changes: quieter mono MP3 at 80 kbps / 44.1 kHz, short fades, cover image omitted.
Keep this attribution accessible from your site's music credits.
"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="A local .mp3 path outside this source checkout")
    args = parser.parse_args()
    output = args.output.expanduser().resolve()
    source_tree = Path(__file__).resolve().parents[1]
    for parent in Path(__file__).resolve().parents:
        if (parent / ".git").is_dir():
            source_tree = parent
            break
    if output == source_tree or source_tree in output.parents:
        parser.error("Save the recording in your own site's local media directory, outside the sharing repository.")
    if output.suffix.lower() != ".mp3" or output.exists() or (output.parent / "ATTRIBUTION.txt").exists():
        parser.error("Choose a new .mp3 path; existing music and attribution files are not overwritten.")
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        parser.error("Install ffmpeg locally first, or configure an authorized recording you already have.")
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="christmas-music-") as temporary:
        original, compact = Path(temporary) / "original.mp3", Path(temporary) / "compact.mp3"
        with urllib.request.urlopen(SOURCE, timeout=30) as response:
            audio = response.read(10_000_001)
        if len(audio) > 10_000_000 or hashlib.sha256(audio).hexdigest() != SOURCE_SHA256:
            raise SystemExit("The source recording changed; nothing was installed. Recheck the author's source first.")
        original.write_bytes(audio)
        subprocess.run([ffmpeg, "-hide_banner", "-loglevel", "error", "-y", "-i", str(original),
            "-map", "0:a:0", "-vn", "-ac", "1", "-ar", "44100", "-af",
            "loudnorm=I=-25:TP=-4:LRA=9,afade=t=in:st=0:d=1.2,afade=t=out:st=128.5:d=2.7",
            "-c:a", "libmp3lame", "-b:a", "80k", "-map_metadata", "-1",
            "-metadata", "title=Silent Night", "-metadata", "artist=Kevin MacLeod", str(compact)], check=True)
        with output.open("xb") as stream:
            stream.write(compact.read_bytes())
        (output.parent / "ATTRIBUTION.txt").write_text(ATTRIBUTION, encoding="utf-8")
    print("Prepared local piano recording:", output)
    print("SHA256:", hashlib.sha256(output.read_bytes()).hexdigest())


if __name__ == "__main__":
    main()
