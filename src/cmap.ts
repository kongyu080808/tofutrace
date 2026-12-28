// Look up just the scalars in the catalogue. Never expand a CJK font into a Set.
export type Coverage = (codepoint: number) => boolean

export function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message)
}

export class Bytes {
  readonly data: DataView
  constructor(buffer: ArrayBufferLike, offset: number, length: number) {
    this.data = new DataView(buffer, offset, length)
  }
  get byteLength() {
    return this.data.byteLength
  }
  u8(at: number) {
    return this.data.getUint8(at)
  }
  u16(at: number) {
    return this.data.getUint16(at)
  }
  u32(at: number) {
    return this.data.getUint32(at)
  }
  tag(at: number) {
    return String.fromCharCode(...this.bytes(at, 4))
  }
  bytes(at: number, size: number) {
    check(at >= 0 && size >= 0 && at + size <= this.byteLength, 'Truncated font table')
    return new Uint8Array(this.data.buffer, this.data.byteOffset + at, size)
  }
  part(at: number, size: number) {
    return view(this.bytes(at, size))
  }
}

export function view(bytes: Uint8Array) {
  return new Bytes(bytes.buffer, bytes.byteOffset, bytes.byteLength)
}

function findSegment(count: number, end: (i: number) => number, cp: number) {
  let lo = 0,
    hi = count
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (end(mid) < cp) lo = mid + 1
    else hi = mid
  }
  return lo
}

function format4(table: Bytes) {
  const n = table.u16(6) / 2
  check(Number.isInteger(n) && n > 0 && 16 + n * 8 <= table.byteLength, 'Invalid format 4 directory')
  const start = (i: number) => table.u16(16 + 2 * (n + i))
  const end = (i: number) => table.u16(14 + 2 * i)
  const rangeAt = (i: number) => 16 + 6 * n + 2 * i
  for (let i = 0; i < n; i++) {
    check(start(i) <= end(i) && (!i || start(i) > end(i - 1)), 'Unsorted format 4 segments')
    const offset = table.u16(rangeAt(i))
    if (offset) {
      const first = rangeAt(i) + offset
      check(
        offset % 2 === 0 &&
          first >= 16 + 8 * n &&
          first + 2 * (end(i) - start(i) + 1) <= table.byteLength,
        'Invalid glyph array',
      )
    }
  }
  return (cp: number) => {
    if (cp >= 0xffff) return 0
    const i = findSegment(n, end, cp)
    if (i === n || cp < start(i)) return 0
    const delta = table.u16(16 + 4 * n + 2 * i)
    const at = rangeAt(i),
      offset = table.u16(at)
    if (!offset) return (cp + delta) & 0xffff
    // Relative to this idRangeOffset word, not to glyphIdArray.
    const id = table.u16(at + offset + 2 * (cp - start(i)))
    return id === 0 ? 0 : (id + delta) & 0xffff
  }
}

function groups(table: Bytes, constant: boolean) {
  const n = table.u32(12)
  check(n <= 0x110000 && 16 + n * 12 <= table.byteLength, 'Invalid cmap group count')
  const start = (i: number) => table.u32(16 + i * 12)
  const end = (i: number) => table.u32(20 + i * 12)
  for (let i = 0; i < n; i++) {
    check(start(i) <= end(i) && (!i || start(i) > end(i - 1)), 'Unsorted cmap groups')
  }
  return (cp: number) => {
    const i = findSegment(n, end, cp)
    return i === n || cp < start(i) ? 0 : table.u32(24 + i * 12) + (constant ? 0 : cp - start(i))
  }
}

function mapping(table: Bytes, format: number) {
  if (format === 4) return format4(table)
  if (format === 12 || format === 13) return groups(table, format === 13)
  if (format === 0) {
    check(table.byteLength >= 262, 'Invalid format 0')
    return (cp: number) => (cp < 256 ? table.u8(6 + cp) : 0)
  }
  const [start, count, offset] =
    format === 6 ? [table.u16(6), table.u16(8), 10] : [table.u32(12), table.u32(16), 20]
  check(offset + count * 2 <= table.byteLength, 'Invalid trimmed array')
  return (cp: number) => (cp >= start && cp < start + count ? table.u16(offset + 2 * (cp - start)) : 0)
}

export function readCmap(data: Bytes, numGlyphs: number) {
  check(data.u16(0) === 0 && numGlyphs > 0, 'Invalid cmap or maxp')
  const records = []
  // Prefer the full-repertoire Unicode map. Unioning alternate platform
  // records can report support the selected font face does not provide.
  const preference = ['3.10', '0.6', '0.4', '3.1', '0.3', '0.2', '0.1', '0.0']
  for (let i = 0; i < data.u16(2); i++) {
    const at = 4 + i * 8
    const priority = preference.indexOf(data.u16(at) + '.' + data.u16(at + 2))
    if (priority < 0) continue
    const offset = data.u32(at + 4)
    const format = data.u16(offset)
    if ([0, 4, 6, 10, 12, 13].includes(format)) records.push({ priority, format, offset })
  }
  check(records.length, 'No supported Unicode cmap subtable')
  const { offset, format } = records.sort((a, b) => a.priority - b.priority)[0]
  const size = format >= 10 ? data.u32(offset + 4) : data.u16(offset + 2)
  const get = mapping(data.part(offset, size), format)
  const has: Coverage = (cp) => {
    const id = get(cp)
    return id > 0 && id < numGlyphs
  }
  return { has, format }
}
