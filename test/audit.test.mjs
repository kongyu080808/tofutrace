import test from 'node:test'
import assert from 'node:assert/strict'
import { entries } from '../src/catalogue.ts'
import { audit, optimize, regressions, report } from '../src/audit.ts'

const src = (content, name = 'app.json', column) => entries({ name, content, column })
const font = (s, size = 10) => ({
  name: 'synthetic',
  size,
  format: 4,
  has: (cp) => s.includes(String.fromCodePoint(cp)),
})
test('JSON pointers escape delimiters and ignore non-string values', () => {
  const approx = src('{"a/b":{"~":[null,1,"雨"]},"__proto__":"cloud"}')
  assert.deepEqual(
    approx.map((x) => x.key),
    ['/a~1b/~0/2', '/__proto__'],
  )
  assert.equal(approx[0].text, '雨')
})
test('ARB skips metadata, TXT retains line numbers, BOM is removed', () => {
  assert.deepEqual(
    src('\uFEFF{"a":"x","@a":{"desc":"for translators"},"@@locale":"en"}', 'a.arb').map((x) => x.text),
    ['x'],
  )
  assert.deepEqual(
    src('\nhello\r\n\r\n雪', 'foo.txt').map((x) => x.key),
    ['L2', 'L4'],
  )
})
test('multiline CSV with escaped quotes and column filtering', () => {
  const csv = 'key,en,zh\r\nbutton,"say ""hi"", now","请\n说"\r\nb,ok,好'
  assert.deepEqual(
    src(csv, 'menu.csv', 'zh').map((x) => x.text),
    ['请\n说', '好'],
  )
  assert.equal(src(csv, 'menu.csv')[0].text, 'say "hi", now')
  assert.equal(src('key\tja\na\t雪', 'x.tsv')[0].key, 'a [ja]')
})
test('invalid inputs fail instead of passing with empty coverage', () => {
  assert.throws(() => src('id,a,a\nx,y,z', 'a.csv'))
  assert.throws(() => src('id,a\nx,"y', 'a.csv'))
  assert.throws(() => src('id,a\nx,y,z', 'a.csv'))
  assert.throws(() => src('id,a\nx,y', 'a.csv', 'b'))
  assert.throws(() => src('[]', 'a.yaml'))
  assert.throws(() => audit([font('x')], []))
  assert.throws(() => audit([font('x')], src('"\\ud800"')))
})
test('accumulates unique sources, supplementary scalars and ordering', () => {
  const a = audit([font('Aa'), font('a🌊')], src('{"one":"A灯灯🌊","two":"灯a🦕"}'))
  assert.deepEqual(
    a.missing.map((g) => g.unicode),
    ['U+706F', 'U+1F995'],
  )
  assert.equal(a.missing[0].count, 3)
  assert.equal(a.primary, 2)
  assert.equal(a.fallback, 1)
  assert.deepEqual(a.missing[0].refs, [0, 1])
  assert.equal(report(a).counts.affected, 2)
  assert.equal(report(a).sources[1].key, '/two')
  assert(!JSON.stringify(report(a)).includes('A灯灯'))
})
test('simple interpolation is optional. Controls and default ignorables are excluded.', () => {
  const source = src('"x{user}{{count}}\\n\\u200d\\ufe0f"')
  assert(audit([font('x')], source).missing.length > 0)
  const a = audit([font('x')], source, { skipPlaceholders: true })
  assert.equal(a.ignored, 3)
  assert.equal(a.missing.length, 0)
})
test('baseline changes are by scalar, not frequency or key', () => {
  const old = report(audit([font('x')], src('{"a":"灯"}')))
  const now = audit([font('x')], src('{"b":"灯灯雪"}'))
  assert.deepEqual(
    regressions(now, old).map((x) => x.char),
    ['雪'],
  )
  assert.throws(() => regressions(now, { schema: 'tofutrace/1', missing: [{}] }))
})
test('byte optimum beats selecting one large fallback and preserves priority order', () => {
  const a = audit([font('a'), font('abc', 11), font('b', 3), font('c', 4)], src('"abc"'))
  assert.deepEqual(a.plan, { savedBytes: 11, omit: [1] })
  assert.equal(a.glyphs[1].owner, 1)
  assert.equal(a.glyphs[1].support, 6)
  assert.deepEqual(optimize([5, 2, 3], [3, 5]), { savedBytes: 5, omit: [2, 3] })
  assert.equal(optimize(new Array(16).fill(1), [32768]).savedBytes, 15)
})
test('exact optimizer agrees with exhaustive enumeration over 500 seeded inputs', () => {
  let seed = 123
  const rand = (n) => ((seed = (seed * 1664525 + 1013904223) >>> 0) >>> 8) % n
  for (let trial = 0; trial < 500; trial++) {
    const n = 1 + rand(9),
      sizes = Array.from({ length: n }, () => rand(20) + 1)
    const masks = Array.from({ length: rand(14) }, () => rand(2 ** n)).filter(Boolean)
    const answer = optimize(sizes, masks)
    let max = 0
    for (let omit = 0; omit < 1 << n; omit++) {
      if (masks.some((m) => (m & ~omit) === 0)) continue
      max = Math.max(
        max,
        sizes.reduce((sum, s, i) => sum + (omit & (1 << i) ? s : 0), 0),
      )
    }
    assert.equal(answer.savedBytes, max)
    const removed = answer.omit.reduce((bits, i) => bits | (1 << (i - 1)), 0)
    assert.ok(masks.every((m) => m & ~removed))
  }
})
