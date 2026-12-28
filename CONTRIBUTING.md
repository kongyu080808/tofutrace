# Contributing

A small, reproducible false positive or false negative is especially useful.

1. Give the exact scalar (for example `U+706F`) and the font format, version and face number.
2. Reduce the catalogue to a few invented keys. A public font link or a tiny synthetic fixture is ideal. Please keep private translations, proprietary fonts and internal paths out of the issue.
3. Describe the expected mapping, the actual entry from the report and the command or browser steps. For a shaping-only issue, name the renderer and language.
4. For a fix, include a focused regression test. Run `npm ci`, `npm test` and `npm run site`. See [the engineering notes](ARCHITECTURE.md) for offline browser and FontTools cross-checks.

Keep the CLI free of runtime npm dependencies. New web features should work from a saved HTML file with the network disabled.
