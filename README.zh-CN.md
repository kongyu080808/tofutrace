# TofuTrace · 翻译缺字追踪

把游戏或应用实际打包的字体和翻译文件拖进页面，查出**哪个字缺失、哪些文案用了它、哪个备用字体能覆盖它**。也能在合并代码前只检查新增缺字。

[**中文演示**](https://kongyu080808.github.io/tofutrace/?lang=zh) · [下载单文件网页版](https://github.com/kongyu080808/tofutrace/releases/latest/download/tofutrace.html) · [English](README.md) · [操作动图](assets/demo.gif)

[![示例中共有 65 个不同字符，橙色表示缺字，点选后能看到翻译键和上下文。](assets/preview.zh.png)](https://kongyu080808.github.io/tofutrace/?lang=zh)

## 先试一次

1. 点橙色的「灯」。这个字在 `/zh/route`、`/zh/notice`、`/ja/route` 三处出现。即使本机能正常显示，示例打包的三个字体文件里仍然没有它。
2. 点顶部「试用补字字体」。加入一个 2,076 字节的 WOFF2 后，65 个字符全部有映射。
3. 点「可节省 2.8 KiB」。主字体固定，工具在最多 16 个备用文件中找出满足当前文案覆盖范围的最小字节组合。移除前请在实际应用里核对字形和排版。

## 换成自己的项目

- 把字体和文案一起拖进页面。首次导入会清空示例，列表顶部是主字体，可以上移调整顺序。
- 字体支持 TTF、OTF、WOFF、单字体 WOFF2、TTC / OTC 的首个字面，以及 Unicode BMFont 文本 `.fnt`。命令行可用 `"font.ttc#1"` 选择第二个字面。BMFont 的体积只计算描述文件，未计入贴图。
- UTF-8 文案支持嵌套 JSON、ARB、TXT、CSV 和 TSV。表格首行是列名，首列是文案键，默认读取其余全部列。命令行可加 `--column zh`。
- 导出 JSON 报告、缺字文本、供 `pyftsubset` 使用的码点列表或完整字符集。用「对比旧报告」查本次新增的缺字。同一缺字出现在新键中不会被重复认定为新增。

网页可断网双击打开，文件留在本机。报告会记录文件名、翻译键和缺失字符，对外分享前请检查这些字段。字符表使用本地显示字体。检查只覆盖码点映射，实际连字、区域字形、表情组合和排版仍需在目标设备验证。

## 命令行

使用 Node.js 22.18 以上的 22.x 版本，或 24 及以上版本。直接运行源码无需安装依赖。

```sh
git clone https://github.com/kongyu080808/tofutrace.git
cd tofutrace
node src/cli.ts -f examples/Manrope.woff2 -f examples/Harbor-Core.woff2 examples/harbor.json
```

这次故意留了 6 个缺字，退出码为 `1`。补上 `-f examples/Harbor-Extra.woff2` 后退出码为 `0`。也可以直接下载 [单文件命令行](https://github.com/kongyu080808/tofutrace/releases/latest/download/tofutrace.mjs)，把命令开头换成 `node tofutrace.mjs`。

```sh
node src/cli.ts -f examples/Manrope.woff2 -f examples/Harbor-Core.woff2 examples/harbor.json --no-fail -o json > baseline.json
node src/cli.ts -f examples/Manrope.woff2 examples/harbor.json --baseline baseline.json
```

第二条命令模拟遗漏备用字体，会发现 36 个新增缺字。`--no-fail` 允许带缺字完成导出，输入错误始终返回 `2`。`--skip-placeholders` 可跳过简单占位符。报告使用 JSON Pointer 标记嵌套键，同名文件可按 `input` 的导入序号区分。

## 接入持续集成

在项目检出后使用以下步骤。请换成仓库内实际存在的路径，每行一个。检查结果会写入 GitHub Actions 的任务摘要。

```yaml
- uses: kongyu080808/tofutrace@v0.1.0
  with:
    fonts: |
      assets/ui.woff2
      assets/han.woff2
    catalogues: |
      locales/zh.json
      locales/ja.json
    # baseline: qa/glyphs.json
```

[全部参数](action.yml) · [构建和算法](ARCHITECTURE.md) · [贡献指南](CONTRIBUTING.md) · [MIT 代码许可](LICENSE) · [字体和第三方许可](NOTICE.md)
