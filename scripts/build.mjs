import { build } from 'esbuild'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const text = async (name) => (await readFile(name, 'utf8')).replaceAll('\r\n', '\n')
const data = async (name) => (await readFile(name)).toString('base64')
const fonts = ['Manrope', 'Harbor-Core', 'Harbor-Signs', 'Harbor-Extra']
const samples = Object.fromEntries(
  await Promise.all(
    fonts.map(async (name) => [name + '.woff2', await data('examples/' + name + '.woff2')]),
  ),
)
await mkdir('dist', { recursive: true })
await build({
  entryPoints: ['src/cli.ts'],
  platform: 'node',
  target: 'node22',
  bundle: true,
  format: 'esm',
  banner: { js: '#!/usr/bin/env node\n/*\n' + (await text('LICENSE')) + '*/' },
  outfile: 'dist/tofutrace.mjs',
})
const bundle = await build({
  entryPoints: ['web/app.ts'],
  platform: 'browser',
  target: 'es2022',
  bundle: true,
  format: 'esm',
  write: false,
  minify: true,
  define: {
    DEMO: JSON.stringify(samples),
    STRINGS: JSON.stringify(await text('examples/harbor.json')),
    BROTLI: JSON.stringify(
      await data(fileURLToPath(import.meta.resolve('brotli-dec-wasm/web/bg.wasm'))),
    ),
  },
})
const notices = await Promise.all(
  [
    'LICENSE',
    'examples/OFL-Harbor.txt',
    'examples/OFL-Manrope.txt',
    'web/OFL-PlexMono.txt',
    'node_modules/brotli-dec-wasm/LICENSE-MIT.txt',
  ].map(text),
)
const style = (await text('web/style.css'))
  .replace('MANROPE', samples['Manrope.woff2'])
  .replace('PLEX', await data('web/PlexMono.woff2'))
const html = (await text('web/index.html'))
  .replace('/* STYLE */', () => style)
  .replace('/* APP */', () => bundle.outputFiles[0].text.replace(/<\/script/gi, '<\\/script'))
  .replace(
    '<!-- LICENSES -->',
    () =>
      '<pre hidden>' + notices.join('\n\n').replaceAll('&', '&amp;').replaceAll('<', '&lt;') + '</pre>',
  )
await writeFile('dist/index.html', html)
if (process.argv.includes('--site')) {
  await mkdir('docs', { recursive: true })
  await writeFile('docs/index.html', html)
}
