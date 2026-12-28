import { readFile, stat } from 'node:fs/promises'
import { basename } from 'node:path'
import { parseArgs } from 'node:util'
import { loadFont } from './node-font.ts'
import { entries, MAX_TEXT, type Entry } from './catalogue.ts'
import { audit, MAX_FONTS, regressions, report, type Audit, type Glyph } from './audit.ts'
import { check } from './cmap.ts'

const help = [
  'TofuTrace 0.1.0   Trace missing glyphs to translation keys',
  'Usage: tofutrace -f primary.ttf [-f fallback.woff2 ...] [options] catalogue.json [...]',
  '  -f, --font PATH      Ordered font stack. Append #1 for a second TTC face.',
  '  -o, --format FMT     text, json, markdown, chars, unicodes or all-chars',
  '      --column NAME    CSV/TSV locale (default: all fields after the first)',
  '      --skip-placeholders   Skip simple {name} and {{name}} tokens',
  '      --baseline PATH  Prior JSON report. Fail only for new missing code points.',
  '      --no-fail        Return 0 for coverage gaps (input errors still return 2)',
  'Exit codes: 0 clean / 1 missing / 2 invalid input',
].join('\n')

const clean = (s: string) => s.replace(/[\p{Cc}\p{Cf}]/gu, ' ')
function summary(a: Audit, issues: Glyph[], md: boolean, hasBaseline: boolean) {
  const esc = (s: string) =>
    md ? clean(s).replace(/[\\|<>&\x60\[\]*_~!#]/g, (c) => '&#' + c.charCodeAt(0) + ';') : clean(s)
  const line =
    a.glyphs.length +
    ' unique · ' +
    a.primary +
    ' primary · ' +
    a.fallback +
    ' fallback · ' +
    a.missing.length +
    ' missing'
  const lines = [(md ? '## ' : '') + 'TofuTrace — ' + line, '']
  if (hasBaseline) lines.push(issues.length + ' newly missing since baseline', '')
  if (md && issues.length) lines.push('| Character | Code | Uses | First source |', '|---|---|---:|---|')
  for (const g of issues.slice(0, 100)) {
    const { file, key, input } = a.entries[g.refs[0]]
    const cells = [esc(g.char), g.unicode, g.count, esc('#' + input + ' ' + file + ' ' + key)]
    lines.push(md ? '| ' + cells.join(' | ') + ' |' : '  ' + cells.join('  '))
  }
  if (issues.length > 100) lines.push('Showing first 100. Use --format json for all entries.')
  if (a.plan.savedBytes)
    lines.push(
      '',
      'Same code point coverage, save ' +
        a.plan.savedBytes +
        ' bytes by omitting: ' +
        a.plan.omit.map((i) => esc(a.fonts[i].name)).join(', ') +
        '. Check shapes before shipping.',
    )
  return lines.join('\n')
}

async function run() {
  const { values: v, positionals: files } = parseArgs({
    allowPositionals: true,
    options: {
      font: { type: 'string', short: 'f', multiple: true },
      format: { type: 'string', short: 'o', default: 'text' },
      help: { type: 'boolean', short: 'h' },
      column: { type: 'string' },
      baseline: { type: 'string' },
      'skip-placeholders': { type: 'boolean' },
      'no-fail': { type: 'boolean' },
    },
  })
  if (v.help) {
    console.log(help)
    return
  }
  check(v.font?.length && files.length, help)
  check(v.font.length <= MAX_FONTS, 'At most 17 fonts')
  const fonts = []
  for (const spec of v.font) fonts.push(await loadFont(spec))
  const source: Entry[] = []
  let size = 0
  for (const [i, file] of files.entries()) {
    size += (await stat(file)).size
    check(size <= MAX_TEXT, 'Combined catalogue size exceeds 8 MiB')
    const content = new TextDecoder('utf-8', { fatal: true }).decode(await readFile(file))
    for (const e of entries({ name: basename(file), content, column: v.column }))
      source.push({ ...e, input: i + 1 })
  }
  const a = audit(fonts, source, { skipPlaceholders: v['skip-placeholders'] })
  const issues = v.baseline
    ? regressions(a, JSON.parse((await readFile(v.baseline, 'utf8')).replace(/^\uFEFF/, '')))
    : a.missing
  switch (v.format) {
    case 'json':
      console.log(
        JSON.stringify(
          { ...report(a), ...(v.baseline ? { newMissing: issues.map((g) => g.unicode) } : {}) },
          null,
          2,
        ),
      )
      break
    case 'text':
    case 'markdown':
      console.log(summary(a, issues, v.format === 'markdown', Boolean(v.baseline)))
      break
    case 'chars':
    case 'all-chars':
      process.stdout.write((v.format === 'chars' ? a.missing : a.glyphs).map((g) => g.char).join(''))
      break
    case 'unicodes':
      process.stdout.write(a.missing.map((g) => g.unicode).join(','))
      break
    default:
      throw new Error('Unknown format. See --help')
  }
  if (issues.length && !v['no-fail']) process.exitCode = 1
}
run().catch((err) => {
  console.error('TofuTrace: ' + (err.message === help ? help : clean(err.message ?? String(err))))
  process.exitCode = 2
})
