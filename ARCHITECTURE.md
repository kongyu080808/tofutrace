# How TofuTrace makes a coverage decision

## Build and verify

Use Node.js 24 or a compatible 22.x release (22.18+). Commit the lockfile. The repository includes a generated offline page under `docs/` so a clone opens without a server.

```sh
npm ci
npm test
npm run site
```

`npm test` type-checks the code, builds `dist/index.html` and `dist/tofutrace.mjs`, then runs the Node test suite. `npm run site` refreshes `docs/index.html` for GitHub Pages. Edit `src/` and `web/`, then regenerate the page before opening a PR. Build output includes font and decoder notices.

Optional tests use a separate Python environment.

```sh
python -m pip install playwright==1.60.0 fonttools==4.63.0 brotli==1.2.0
python -m playwright install chromium
python test/browser.py
python scripts/verify-fonts.py
```

The browser test runs offline, exercises the demo and checks local file import, baseline comparison, downloads, failed input and narrow viewports. The reference check enumerates all Unicode code points against FontTools on each fixture. To check your own file, pass its path after `verify-fonts.py`. The synthetic cases in `test/font.test.mjs` isolate offsets, group boundaries, collections and glyph ID zero.

## Input and matching

1. `src/catalogue.ts` collects string values and keeps JSON Pointer paths or row labels. It skips ARB metadata, preserves TXT line numbers and supports quoted, multiline CSV cells. Duplicate JSON keys follow JavaScript's last-value rule. CSV needs a unique header row.
2. `src/font.ts` reads only the `cmap` and `maxp` tables of an OpenType face. WOFF uses deflate where needed. For WOFF2 it walks the variable-length directory, checks transformed sizes, decompresses the shared stream and slices the two untransformed tables. It does not reconstruct outlines. Node uses `node:zlib`. The browser uses a bundled Brotli decoder and native deflate support.
3. `src/cmap.ts` prefers a full Unicode repertoire map. It handles formats 0, 4, 6, 10, 12 and 13. A glyph ID of zero or one beyond the font's declared glyph count is missing. Unmapped platform-specific symbol fonts and WOFF2 collections are unsupported.
4. `src/audit.ts` iterates Unicode scalar values in the original normalization form. It excludes control and default-ignorable characters. Spaces count. A bit mask records every supporting file. The first set bit is the owner, with the primary at index zero. A source string can contribute many uses of one character but appears only once in its references.

The grid renders characters with local display fonts. A code point mapping does not establish correct shaping, regional forms, language coverage or useful outlines. Last-resort fonts may map many code points to one generic glyph.

## Smallest fallback set

Keep the primary fixed. For every code point covered only by fallbacks, record a bit mask `S` of all supporting fallbacks. A proposed set of omitted files `D` is invalid if it contains any complete `S`. Missing characters and characters supported by the primary impose no constraints.

The optimizer marks each `S` invalid and propagates invalidity to every superset with a subset zeta transform. Among the remaining masks it maximizes omitted file bytes, then omitted file count. Kept files retain their input order. The objective is stored size, independent of which files a browser actually downloads. Dropping an earlier fallback can change appearance.

For `n` fallbacks, after collecting masks the optimizer takes `O(n × 2ⁿ)` time and `O(2ⁿ)` space. At 16 fallbacks there are 65,536 subsets. A deterministic test compares the result to direct enumeration on 500 generated cases.

## Report contract

The JSON schema ID is `tofutrace/1`. `counts.unique` counts distinct scalars. Each `missing[]` item contains `char`, `unicode`, `count` and zero-based `refs` into `sources`. A source has a file basename, a one-based input number and a key. `plan.omit` contains zero-based indices into `fonts`. `newMissing` appears when comparing against an earlier report.

A baseline is the set of code points missing at a previous scan. Changes to translation keys, font order and the number of occurrences do not independently count as regressions. Keep settings consistent. JSON and Unicode lists can reveal unreleased characters and keys.

## Bounds and references

- Up to 17 font files, 64 MiB each, 96 MiB for a decoded WOFF2 table stream.
- Up to 8 MiB of text input, 200,000 strings per catalogue, a JSON nesting depth of 100 and five million checked characters per scan.
- Parsing happens on the main thread in the browser. For very large batches use the CLI.
- Format references include the [OpenType character map](https://learn.microsoft.com/en-us/typography/opentype/spec/cmap), the [WOFF2 table directory](https://www.w3.org/TR/WOFF2/#table_dir_format) and the [BMFont descriptor](https://www.angelcode.com/products/bmfont/doc/file_format.html).
