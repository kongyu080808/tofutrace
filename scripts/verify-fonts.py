"""Compare supported Unicode cmaps to FontTools, checking every Unicode code point.
Usage from repo root: python scripts/verify-fonts.py [file.ttf ...]
"""
from pathlib import Path
from subprocess import check_output
import sys

from fontTools.ttLib import TTFont

js = """
import {loadFont} from './src/node-font.ts'
const font = await loadFont(process.argv[1])
const out = []
for (let cp=0; cp<=0x10ffff; cp++) if (font.has(cp)) out.push(cp)
console.log(out.join(','))
"""
paths = [Path(s) for s in sys.argv[1:]] or list(Path("examples").glob("*.woff2"))
assert paths
for path in paths:
    with TTFont(path, fontNumber=0) as font:
        expected = sorted(cp for cp, glyph in font.getBestCmap().items() if glyph != ".notdef")
    actual = check_output(["node", "--input-type=module", "-e", js, str(path.resolve())], text=True)
    got = [int(n) for n in actual.strip().split(",") if n]
    assert got == expected, (path.name, sorted(set(expected) ^ set(got))[:10])
    print(path.name, len(got), "matched")
