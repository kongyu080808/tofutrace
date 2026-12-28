import { test } from 'node:test'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { deflateSync } from 'node:zlib'
import { parseFont } from '../src/font.ts'
import { loadFont, decode } from '../src/node-font.ts'
import { readCmap, view } from '../src/cmap.ts'
import { audit } from '../src/audit.ts'
import { entries } from '../src/catalogue.ts'

const be = (...words) => Buffer.from(words.flatMap((x) => [x >> 8, x & 255]))
const cmap = (fmt, ...body) => be(0, 1, 3, fmt === 4 ? 1 : 10, 0, 12, fmt, ...body)
const cm4 = cmap(4, 36, 0, 4, 4, 1, 0, 66, 65535, 0, 65, 65535, 2, 1, 4, 0, 4, 0)
test('format 4 indirect offsets, zero glyph and delta, bounded by maxp', () => {
  const map = readCmap(view(cm4), 10)
  assert(map.has(65))
  assert(!map.has(66))
  assert(!map.has(67))
  assert(!readCmap(view(cm4), 6).has(65))
  assert.throws(() => readCmap(view(cm4.subarray(0, 40)), 10))
})
test('format 12 supplementary characters and format 13 constant ids', () => {
  for (const fmt of [12, 13]) {
    const map = readCmap(view(cmap(fmt, 0, 0, 28, 0, 0, 0, 1, 1, 12, 1, 15, 0, 7)), 9)
    assert(map.has(65548))
    assert.equal(map.has(65550), fmt === 13)
    assert(!map.has(65547))
  }
})
function mockSfnt(ct = 0) {
  const offset = ct ? 16 : 0
  const tables = Buffer.concat([
    be(1, 0, 2, 0, 0, 0),
    Buffer.from('cmap'),
    be(0, 0, 0, 44 + offset, 0, cm4.length),
    Buffer.from('maxp'),
    be(0, 0, 0, 44 + offset + cm4.length, 0, 6),
    cm4,
    be(1, 0, 10),
  ])
  return ct ? Buffer.concat([Buffer.from('ttcf'), be(1, 0, 0, 1, 0, offset), tables]) : tables
}
test('SFNT and TTC use absolute offsets and validate face index', async () => {
  for (const ct of [0, 1]) {
    const data = mockSfnt(ct)
    assert((await parseFont('A.ttf', data, decode)).has(65))
    await assert.rejects(parseFont('A.ttf', data, decode, 1))
  }
})
test('WOFF with compressed cmap and uncompressed maxp', async () => {
  const compressed = deflateSync(cm4)
  assert(compressed.length < cm4.length)
  const buf = Buffer.concat([
    Buffer.from('wOFF'),
    be(1, 0, 0, 0, 2),
    Buffer.alloc(30),
    Buffer.from('cmap'),
    be(0, 84, 0, compressed.length, 0, cm4.length, 0, 0),
    Buffer.from('maxp'),
    be(0, 84 + compressed.length, 0, 6, 0, 6, 0, 0),
    compressed,
    be(1, 0, 10),
  ])
  assert((await parseFont('x.woff', buf, decode)).has(65))
})
test('Unicode text BMFont identifiers, including supplementary', async () => {
  const font = await parseFont(
    'game.fnt',
    Buffer.from('info unicode=1\nchar id=123 x=1\nchar id=128514 x=0\n'),
    decode,
  )
  assert(font.has(128514))
  assert(!font.has(0))
  await assert.rejects(parseFont('bad.fnt', Buffer.from('info unicode=0\nchar id=126'), decode))
})
test('real WOFF2 fixtures from two font families, cover the missing set exactly', async () => {
  const files = ['Manrope', 'Harbor-Core', 'Harbor-Signs', 'Harbor-Extra']
  const fonts = await Promise.all(files.map((f) => loadFont('examples/' + f + '.woff2')))
  const source = entries({
    name: 'harbor.json',
    content: await readFile('examples/harbor.json', 'utf8'),
  })
  const a = audit(fonts.slice(0, 3), source)
  assert.equal(a.glyphs.length, 65)
  assert.deepEqual(
    a.missing.map((g) => g.char),
    [...'灯塔港鲸★鯨'],
  )
  assert.deepEqual(a.plan.omit, [2])
  assert.equal(audit(fonts, source).missing.length, 0)
})
test('truncated data, unsupported types and oversized declared output fail closed', async () => {
  const real = await readFile('examples/Harbor-Extra.woff2')
  for (const bad of [
    Buffer.alloc(0),
    Buffer.from('random'),
    real.subarray(0, 32),
    real.subarray(0, 120),
  ]) {
    await assert.rejects(parseFont('x', bad, decode))
  }
  const fake = Buffer.concat([
    Buffer.from('wOF2'),
    be(1, 0, 0, 60, 1),
    Buffer.alloc(34),
    Buffer.from([0, 0xff, 0xff, 0xff, 0x7f]),
  ])
  await assert.rejects(parseFont('x', fake, decode), /96 MiB/)
})
