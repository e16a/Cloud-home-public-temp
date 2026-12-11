#!/usr/bin/env python3
"""Package only the public, reviewed plugin files; write the ZIP outside checkout."""
import argparse
import hashlib
from pathlib import Path
import zipfile

FILES = (
    'README.md', 'INTEGRATION.md', 'MUSIC.md', 'LICENSE', 'plugin.json', 'package.json',
    'config.example.js', 'index.html', 'demo.js', 'demo.css', 'server.py',
    'web/christmas.js', 'web/christmas.css', 'web/store.js', 'web/snow.js', 'web/yeti-v7.js',
    'tools/fetch-music.py', 'tools/build-plugin.py',
)


def build(output):
    root = Path(__file__).resolve().parents[1]
    output = Path(output).expanduser().resolve()
    checkout = next((p for p in root.parents if (p / '.git').is_dir()), root)
    if output == checkout or checkout in output.parents:
        raise ValueError('Write the downloadable archive outside the sharing repository.')
    for name in FILES:
        source = root / name
        if source.is_symlink() or not source.is_file() or not source.resolve().is_relative_to(root):
            raise ValueError('Missing or unexpected release file: ' + name)
    output.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(output, 'w', compression=zipfile.ZIP_DEFLATED) as archive:
        for name in FILES:
            archive.write(root / name, 'christmas-plugin/' + name)
    return output


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    result = build(args.output)
    print(result.name, result.stat().st_size, 'bytes')
    print('SHA256:', hashlib.sha256(result.read_bytes()).hexdigest())
