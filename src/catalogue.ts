import { check } from './cmap.ts'

export type Entry = { file: string; key: string; text: string; input?: number }
export type Catalogue = { name: string; content: string; column?: string }
export const MAX_TEXT = 8 * 1024 * 1024

function parseTable(text: string, delimiter: string) {
  const records: string[][] = []
  let row: string[] = [],
    field = '',
    quoted = false,
    closed = false
  for (let i = 0; i <= text.length; i++) {
    const c = text[i]
    if (quoted) {
      check(c !== undefined, 'Unterminated quoted field')
      if (c !== '"') field += c
      else if (text[i + 1] === '"') {
        field += '"'
        i++
      } else {
        quoted = false
        closed = true
      }
    } else if (c === delimiter || c === '\n' || c === '\r' || c === undefined) {
      row.push(field)
      field = ''
      closed = false
      if (c !== delimiter) {
        if (row.length > 1 || row[0]) records.push(row)
        row = []
        if (c === '\r' && text[i + 1] === '\n') i++
      }
    } else {
      check(!closed, 'Unexpected character after quoted field')
      if (c === '"') {
        check(!field, 'Unexpected quotation mark')
        quoted = true
      } else field += c
    }
  }
  return records
}

export function entries({ name: file, content, column }: Catalogue): Entry[] {
  const text = content.replace(/^\uFEFF/, '')
  const out: Entry[] = []
  function add(key: string, value: string) {
    check(out.length < 200000, 'Too many strings in ' + file)
    out.push({ file, key, text: value })
  }
  if (/\.(json|arb)$/i.test(file)) {
    const arb = /\.arb$/i.test(file)
    function walk(value: unknown, path: string, depth: number) {
      check(depth <= 100, 'JSON nesting exceeds 100')
      if (typeof value === 'string') add(path, value)
      if (value !== null && typeof value === 'object') {
        for (const [key, child] of Object.entries(value)) {
          if (arb && !depth && key.startsWith('@')) continue
          walk(child, path + '/' + key.replaceAll('~', '~0').replaceAll('/', '~1'), depth + 1)
        }
      }
    }
    walk(JSON.parse(text), '', 0)
  } else if (/\.[ct]sv$/i.test(file)) {
    const [header, ...rows] = parseTable(text, /\.tsv$/i.test(file) ? '\t' : ',')
    check(
      header?.length > 1 && new Set(header).size === header.length,
      'Expected unique headers: key,locale,…',
    )
    const idx = column ? header.indexOf(column) : -1
    check(!column || idx > 0, 'Unknown locale column: ' + column)
    rows.forEach((r, i) => {
      check(r.length === header.length, 'Invalid field count at record ' + (i + 2))
      r.forEach((s, j) => {
        if (j && (idx < 0 || j === idx)) add((r[0] || '#' + (i + 2)) + ' [' + header[j] + ']', s)
      })
    })
  } else if (/\.txt$/i.test(file)) {
    text.split(/\r\n?|\n/).forEach((s, i) => {
      if (s) add('L' + (i + 1), s)
    })
  } else throw new Error('Unsupported text format: ' + file)
  return out
}
