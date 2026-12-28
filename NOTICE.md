# Notices

The TofuTrace code is under the [MIT license](LICENSE). The browser bundle includes its license and the notices for the following assets.

| Asset | Origin | License |
| --- | --- | --- |
| `Manrope.woff2` | [Manrope](https://github.com/googlefonts/manrope), Latin variable file from `@fontsource-variable/manrope` 6.0.0 | [SIL OFL 1.1](examples/OFL-Manrope.txt) |
| `Harbor-*.woff2` | Small renamed demonstration subsets derived from [Noto Sans SC](https://github.com/google/fonts/tree/main/ofl/notosanssc) | [SIL OFL 1.1](examples/OFL-Harbor.txt) |
| `PlexMono.woff2` | [IBM Plex Mono](https://github.com/IBM/plex), Latin 400 from `@fontsource/ibm-plex-mono` 6.0.1 | [SIL OFL 1.1](web/OFL-PlexMono.txt) |
| WOFF2 Brotli decompression | [brotli-dec-wasm](https://github.com/ustclug-dev/brotli-dec-wasm) 2.3.2 | MIT option, copyright 2026 Yulong Ming. The complete MIT notice is embedded in the HTML. |

To regenerate the three Harbor subsets, install FontTools 4.63.0 and Brotli 1.2.0, then run `python scripts/make-examples.py path/to/NotoSansSC.ttf`. The original variable font used for these samples has SHA-256 `a3041811a78c361b1de50f953c805e0244951c21c5bd412f7232ef0d899af0da`. The demo pins weight 500 and restricts the character sets for the coverage exercise.
