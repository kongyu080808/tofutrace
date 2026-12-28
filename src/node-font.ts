import { brotliDecompressSync, inflateSync } from 'node:zlib'
import { readFile, stat } from 'node:fs/promises'
import { basename } from 'node:path'
import { check } from './cmap.ts'
import { MAX_FONT, parseFont, type Decode } from './font.ts'

export const decode: Decode = async (input, maxOutputLength, kind) =>
  (kind === 'brotli' ? brotliDecompressSync : inflateSync)(input, { maxOutputLength })

export async function loadFont(spec: string) {
  const [, file, index] = spec.match(/^(.*?)(?:#(\d+))?$/)!
  check((await stat(file)).size <= MAX_FONT, 'Font exceeds 64 MiB: ' + basename(file))
  return parseFont(basename(spec), await readFile(file), decode, Number(index ?? 0))
}
