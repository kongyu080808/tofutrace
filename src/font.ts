import { type Bytes, type Coverage, check, readCmap, view } from './cmap.ts'

export type Font = { name: string; size: number; has: Coverage; format: number | 'BMFont' }
export type Decode = (
  bytes: Uint8Array,
  limit: number,
  compression: 'deflate' | 'brotli',
) => Promise<Uint8Array>
export const MAX_FONT = 64 * 1024 * 1024
const MAX_TABLES = 96 * 1024 * 1024

// Only cmap and maxp are needed. Copy them out of the decompression buffer
// so looking up later text does not keep an entire CJK font resident.
type Tables = Map<string, Bytes>
function save(tables: Tables, name: string, bytes: Uint8Array) {
  check(!tables.has(name), 'Duplicate table ' + name)
  tables.set(name, view(Uint8Array.from(bytes)))
}
const wanted = (name: string) => name === 'cmap' || name === 'maxp'

function sfnt(f: Bytes, face: number) {
  const collection = f.tag(0) === 'ttcf'
  check(!face || collection, 'Face index requires a TTC or OTC file')
  if (collection) check(face < f.u32(8), 'Face index out of range')
  const base = collection ? f.u32(12 + 4 * face) : 0
  check(
    f.u32(base) === 0x00010000 || ['true', 'OTTO'].includes(f.tag(base)),
    'Expected a TTF, OTF, TTC, WOFF, WOFF2 or text BMFont file',
  )
  const tables: Tables = new Map()
  for (let i = 0; i < f.u16(base + 4); i++) {
    const p = base + 12 + 16 * i,
      tag = f.tag(p)
    if (wanted(tag)) save(tables, tag, f.bytes(f.u32(p + 8), f.u32(p + 12)))
  }
  return tables
}

async function woff(f: Bytes, decode: Decode) {
  const tables: Tables = new Map()
  for (let i = 0; i < f.u16(12); i++) {
    const p = 44 + 20 * i,
      tag = f.tag(p)
    if (!wanted(tag)) continue
    const src = f.bytes(f.u32(p + 4), f.u32(p + 8)),
      size = f.u32(p + 12)
    check(size >= src.length && size <= MAX_FONT, 'Invalid WOFF table length')
    const raw = size === src.length ? src : await decode(src, size, 'deflate')
    check(raw.length === size, 'Truncated WOFF table')
    save(tables, tag, raw)
  }
  return tables
}

async function woff2(f: Bytes, decode: Decode) {
  check(f.tag(4) !== 'ttcf', 'WOFF2 collections are unsupported. Export one face first.')
  const tables: Tables = new Map()
  let p = 48,
    length = 0
  function base128() {
    let x = 0
    for (let i = 0; i < 5; i++) {
      const b = f.u8(p++)
      check((i > 0 || b !== 128) && x < 2 ** 25, 'Invalid WOFF2 UIntBase128')
      x = x * 128 + (b & 127)
      if (!(b & 128)) return x
    }
    throw new Error('Invalid WOFF2 integer')
  }
  // Only the tags with special transforms and our two target tables matter.
  const known: Record<number, string> = { 0: 'cmap', 4: 'maxp', 10: 'glyf', 11: 'loca' }
  const ranges = []
  for (let i = 0; i < f.u16(12); i++) {
    const flags = f.u8(p++),
      kind = flags & 63
    const tag = kind === 63 ? f.tag(p) : (known[kind] ?? '')
    if (kind === 63) p += 4
    const nullTransform = tag === 'glyf' || tag === 'loca' ? 3 : 0
    const transformed = flags >> 6 !== nullTransform
    const original = base128()
    const size = transformed ? base128() : original
    if (wanted(tag)) {
      check(!transformed, 'Unsupported WOFF2 transform on ' + tag)
      ranges.push({ tag, start: length, size })
    }
    length += size
  }
  check(length > 0 && length <= MAX_TABLES, 'WOFF2 expands beyond 96 MiB or is empty')
  const raw = await decode(f.bytes(p, f.u32(20)), length, 'brotli')
  check(raw.length === length, 'WOFF2 decompressed size mismatch')
  for (const { tag, start, size } of ranges) save(tables, tag, raw.subarray(start, start + size))
  return tables
}

function bitmap(bytes: Uint8Array) {
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  check(!/\bunicode=0\b/.test(text), 'Only Unicode BMFont descriptors are supported')
  const ids = new Set<number>()
  for (const match of text.matchAll(/^\s*char[ \t]+[^\n]*?\bid\s*=\s*(\d+)\b/gm)) {
    const id = Number(match[1])
    if (id <= 0x10ffff) ids.add(id)
  }
  check(ids.size, 'No char id entries in text BMFont descriptor')
  return { has: (cp: number) => ids.has(cp), format: 'BMFont' as const }
}

export async function parseFont(
  name: string,
  bytes: Uint8Array,
  decode: Decode,
  face = 0,
): Promise<Font> {
  const size = bytes.byteLength
  check(size > 0 && size <= MAX_FONT, 'Expected a nonempty font up to 64 MiB')
  check(Number.isSafeInteger(face) && face >= 0, 'Invalid face index')
  try {
    const f = view(bytes)
    const kind = f.tag(0)
    if (face > 0) check(kind === 'ttcf', 'Face index requires a collection')
    if (/\.fnt$/i.test(name)) return { name, size, ...bitmap(bytes) }
    const tables =
      kind === 'wOF2' ? await woff2(f, decode) : kind === 'wOFF' ? await woff(f, decode) : sfnt(f, face)
    const cmap = tables.get('cmap'),
      maxp = tables.get('maxp')
    check(cmap && maxp, 'Font needs cmap and maxp tables')
    return { name, size, ...readCmap(cmap, maxp.u16(4)) }
  } catch (err) {
    throw new Error(
      name +
        ': ' +
        (err instanceof RangeError
          ? 'Truncated font'
          : err instanceof Error
            ? err.message
            : String(err)),
    )
  }
}
