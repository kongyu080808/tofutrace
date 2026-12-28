import type { Entry } from './catalogue.ts'
import type { Font } from './font.ts'
import { check } from './cmap.ts'

export type Glyph = {
  char: string
  unicode: string
  count: number
  owner: number
  support: number
  refs: number[]
}
export const hex = (cp: number) => 'U+' + cp.toString(16).padStart(4, '0').toUpperCase()
export const MAX_FONTS = 17

/**
 * A fallback can be dropped if the omitted set contains no complete support
 * mask. A subset zeta transform propagates invalidity to all supersets.
 * Minimize total bytes with the primary pinned; prefer fewer files on ties.
 * Time O(n 2^n) for n fallback files, independent of catalogue length.
 */
export function optimize(sizes: number[], masks: Iterable<number>) {
  const n = sizes.length
  check(n < MAX_FONTS, 'At most 16 fallbacks')
  const limit = 1 << n
  const invalid = new Uint8Array(limit)
  for (const mask of masks) if (mask) invalid[mask] = 1
  for (let bit = 1; bit < limit; bit *= 2) {
    for (let mask = bit; mask < limit; mask++) {
      if (mask & bit) invalid[mask] |= invalid[mask ^ bit]
    }
  }
  const sizesByMask = new Float64Array(limit)
  const counts = new Uint8Array(limit)
  let best = 0
  for (let mask = 1; mask < limit; mask++) {
    if (invalid[mask]) continue
    const bit = mask & -mask,
      prev = mask ^ bit
    sizesByMask[mask] = sizesByMask[prev] + sizes[31 - Math.clz32(bit)]
    counts[mask] = counts[prev] + 1
    if (
      sizesByMask[mask] > sizesByMask[best] ||
      (sizesByMask[mask] === sizesByMask[best] && counts[mask] > counts[best])
    )
      best = mask
  }
  return {
    savedBytes: sizesByMask[best],
    omit: sizes.flatMap((_, i) => (best & (1 << i) ? [i + 1] : [])),
  }
}

export function audit(fonts: Font[], entries: Entry[], opts: { skipPlaceholders?: boolean } = {}) {
  check(fonts.length && fonts.length <= MAX_FONTS, 'Choose 1–17 fonts')
  const seen = new Map<number, Glyph>()
  let ignored = 0,
    total = 0
  entries.forEach(({ text }, ref) => {
    const source = opts.skipPlaceholders ? text.replace(/\{\{[\w.-]+\}\}|\{[\w.-]+\}/g, '') : text
    for (const char of source) {
      if (/[\p{Cc}\p{Default_Ignorable_Code_Point}]/u.test(char)) {
        ignored++
        continue
      }
      const cp = char.codePointAt(0)!
      check(cp < 0xd800 || cp > 0xdfff, 'Invalid Unicode surrogate in ' + entries[ref].file)
      check(++total <= 5000000, 'More than 5 million characters in one scan')
      let glyph = seen.get(cp)
      if (!glyph) {
        const support = fonts.reduce((m, f, i) => (f.has(cp) ? m | (1 << i) : m), 0)
        glyph = {
          char,
          unicode: hex(cp),
          count: 0,
          owner: support ? 31 - Math.clz32(support & -support) : -1,
          support,
          refs: [],
        }
        seen.set(cp, glyph)
      }
      glyph.count++
      if (glyph.refs.at(-1) !== ref) glyph.refs.push(ref)
    }
  })
  check(seen.size, 'No scannable characters in this input')
  const glyphs = [...seen.values()]
  const missing = glyphs.filter((g) => g.owner < 0)
  const primary = glyphs.filter((g) => g.owner === 0).length
  const fallback = glyphs.length - missing.length - primary
  const plan = optimize(
    fonts.slice(1).map((f) => f.size),
    glyphs.filter((g) => g.owner > 0).map((g) => g.support >> 1),
  )
  return { glyphs, missing, primary, fallback, total, ignored, plan, fonts, entries }
}
export type Audit = ReturnType<typeof audit>

// No surrounding translation text or absolute file paths in reports.
export function report(a: Audit) {
  const keys = [...new Set(a.missing.flatMap((g) => g.refs))]
  const ids = new Map(keys.map((k, id) => [k, id]))
  return {
    schema: 'tofutrace/1',
    fonts: a.fonts.map(({ name, size, format }, i) => ({
      name,
      bytes: size,
      format,
      used: a.glyphs.filter((g) => g.owner === i).length,
    })),
    counts: {
      strings: a.entries.length,
      characters: a.total,
      ignored: a.ignored,
      unique: a.glyphs.length,
      primary: a.primary,
      fallback: a.fallback,
      missing: a.missing.length,
      affected: keys.length,
    },
    missing: a.missing.map(({ char, unicode, count, refs }) => ({
      char,
      unicode,
      count,
      refs: refs.map((i) => ids.get(i)!),
    })),
    sources: keys.map((i) => ({
      file: a.entries[i].file,
      key: a.entries[i].key,
      input: a.entries[i].input,
    })),
    plan: a.plan,
  }
}

export function regressions(a: Audit, baseline: unknown) {
  const obj = baseline as ReturnType<typeof report>
  check(
    obj?.schema === 'tofutrace/1' && Array.isArray(obj.missing),
    'Expected a TofuTrace JSON baseline',
  )
  const before = new Set(
    obj.missing.map((g) => {
      check(
        typeof g?.char === 'string' &&
          Array.from(g.char).length === 1 &&
          g.unicode === hex(g.char.codePointAt(0)!),
        'Malformed baseline glyph',
      )
      return g.unicode
    }),
  )
  return a.missing.filter((g) => !before.has(g.unicode))
}
