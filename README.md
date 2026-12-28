# TofuTrace

**Find the translation key behind a missing glyph.** Drop your shipped fonts and locale files into an offline page, or run the same check on every pull request.

[**Try the demo**](https://kongyu080808.github.io/tofutrace/?lang=en) · [Offline HTML](https://github.com/kongyu080808/tofutrace/releases/latest/download/tofutrace.html) · [中文说明](README.zh-CN.md) · [CI](https://github.com/kongyu080808/tofutrace/actions/workflows/ci.yml) · [How it works](ARCHITECTURE.md)

[![TofuTrace checks a transit app, traces 灯 to three strings, then resolves all six gaps with a small fallback.](assets/demo.gif)](https://kongyu080808.github.io/tofutrace/?lang=en)

## Try it in 20 seconds

Open the demo. Select **灯** in the orange row. It occurs in `/zh/route`, `/zh/notice` and `/ja/route`. A developer machine may display it just fine using a system font. None of the three font files in the sample contains it.

Click **Try a fallback**. Adding a 2,076-byte WOFF2 brings the sample from 59/65 to 65/65 covered code points. **Save 2.8 KiB** shows a different file you can drop while preserving that coverage. Check the appearance in your app before dropping any font.

## Bring a real project

1. Drag in fonts and translations together. The first real import clears all demo inputs. The top font is the primary. Use the arrows to adjust priority.
2. Filter by **Missing**, search a code point such as `U+706F`, or select a character to see its sources. The inspector displays up to 100 matching entries.
3. Export a JSON report, missing characters, missing Unicode values for `pyftsubset`, or the complete character set. **Compare previous report** loads a saved JSON report and identifies newly missing characters.

| Input | How it is read |
| --- | --- |
| TTF, OTF, WOFF, WOFF2 | One Unicode `cmap`, with glyph IDs checked against `maxp`. |
| TTC, OTC | First face in the browser. Select a zero-based face in the CLI with `"collection.ttc#1"`. |
| BMFont | Unicode `.fnt` text descriptors. The optimizer counts descriptor bytes only. |
| JSON, ARB | Nested string values. JSON Pointer identifies each key. Top-level ARB metadata starting with `@` is skipped. |
| CSV, TSV | Header required. First field is the key, other fields are translations. CLI `--column ja` selects one. |
| TXT | One entry per nonempty line. All text inputs use UTF-8. |

The page processes files locally, even on `file://`. There are no analytics, CDN requests or uploads. JSON reports include filenames, keys, missing characters and counts. Review those fields before sharing.

## CLI

Clone the repo and use Node.js 22.18+ on the 22.x line, or Node.js 24+. The CLI uses Node built-ins. No package installation is needed to run the source.

```sh
git clone https://github.com/kongyu080808/tofutrace.git
cd tofutrace
node src/cli.ts -f examples/Manrope.woff2 -f examples/Harbor-Core.woff2 examples/harbor.json
```

The example intentionally exits `1`. Add `-f examples/Harbor-Extra.woff2` for a clean run. The [single-file CLI](https://github.com/kongyu080808/tofutrace/releases/latest/download/tofutrace.mjs) works with `node tofutrace.mjs` and the same arguments.

```sh
# Adopt a baseline without fixing every legacy gap on day one
node src/cli.ts -f examples/Manrope.woff2 -f examples/Harbor-Core.woff2 examples/harbor.json --no-fail -o json > baseline.json

# Accidentally removing Harbor-Core now fails on 36 newly missing characters
node src/cli.ts -f examples/Manrope.woff2 examples/harbor.json --baseline baseline.json

# Write the exact missing set for a font atlas
node src/cli.ts -f examples/Manrope.woff2 examples/harbor.json --no-fail -o chars > missing.txt
```

- `-o text|markdown|json|chars|unicodes|all-chars` selects the output. Text and Markdown show the first 100 problems. JSON includes all sources.
- `--baseline report.json` compares missing **code points** across runs. The same missing character in a new key is an existing gap. JSON includes `newMissing`. Character lists always describe the full current scan.
- `--skip-placeholders` ignores simple `{name}` and `{{count}}` tokens. It does not evaluate ICU templates.
- Exit `0` means no relevant gaps, `1` means gaps, `2` means invalid input. `--no-fail` suppresses exit `1`.

## GitHub Action

After checking out your app, provide literal paths relative to the workspace, one per line. The action writes a Markdown job summary. It reads files already available on the runner.

```yaml
- uses: actions/checkout@v7
- uses: kongyu080808/tofutrace@v0.1.0
  with:
    fonts: |
      assets/ui.woff2
      assets/han.woff2
    catalogues: |
      locales/zh.json
      locales/ja.json
    # baseline: qa/glyphs.json
    # fail-on-missing: 'false'
```

See [action.yml](action.yml) for all inputs. Pinned revisions are recommended for production workflows.

## What a pass means

A mapped character can still render incorrectly. The grid uses local display fonts to identify characters. It does not preview shaping in the supplied font. Test complex scripts, combining marks, emoji sequences, variation selectors and regional Han forms in your target renderer. The primary font is pinned during optimization. Up to 16 fallback files are considered by stored byte size.

[Build, limits and tests](ARCHITECTURE.md) · [Report a reproducible case](CONTRIBUTING.md) · [MIT code](LICENSE) · [Fonts and third-party notices](NOTICE.md)
