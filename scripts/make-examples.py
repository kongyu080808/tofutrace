"""Regenerate the three small demo fonts. Supply an OFL Noto Sans SC variable TTF."""
import json
import sys
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

out = Path(__file__).resolve().parents[1] / "examples"
catalogue = json.loads((out / "harbor.json").read_text("utf-8"))
used = {c for lang in catalogue.values() for s in lang.values() for c in s if ord(c) > 127}
missing = set("灯塔鲸鯨★港")
for name, chars in [("Harbor-Core", used - missing),
                    ("Harbor-Signs", set("夜航入口地图一日券乗り場")),
                    ("Harbor-Extra", missing)]:
    font = TTFont(sys.argv[1], recalcTimestamp=False)
    opts = subset.Options()
    opts.name_IDs = [0, 1, 2, 3, 4, 5, 6, 13, 14]
    sub = subset.Subsetter(options=opts)
    sub.populate(text="".join(sorted(chars)))
    sub.subset(font)
    if "fvar" in font:
        instantiateVariableFont(font, {"wght": 500}, inplace=True)
    assert set(font.getBestCmap()) >= set(map(ord, chars))
    for item in font["name"].names:
        if item.nameID in (1, 3, 4, 6):
            item.string = name.encode(item.getEncoding())
    font.flavor = "woff2"
    font.save(out / (name + ".woff2"))
