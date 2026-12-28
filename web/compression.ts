import { BrotliDecStream, initSync } from 'brotli-dec-wasm/web'
import type { Decode } from '../src/font.ts'
import { check } from '../src/cmap.ts'

declare const BROTLI: string
export function unbase64(s: string) {
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
}

let ready = false
export const decode: Decode = async (input, limit, kind) => {
  if (kind === 'brotli') {
    if (!ready) {
      initSync({ module: unbase64(BROTLI) })
      ready = true
    }
    const stream = new BrotliDecStream()
    try {
      const result = stream.dec(input, limit + 1)
      try {
        check(result.code === 1 && result.input_offset === input.length, 'WOFF2 size or stream mismatch')
        return result.buf
      } finally {
        result.free()
      }
    } finally {
      stream.free()
    }
  }
  const reader = new Blob([Uint8Array.from(input)])
    .stream()
    .pipeThrough(new DecompressionStream('deflate'))
    .getReader()
  const output = new Uint8Array(limit)
  let pos = 0
  try {
    while (true) {
      const chunk = await reader.read()
      if (chunk.done) break
      check(pos + chunk.value.length <= limit, 'Invalid WOFF size')
      output.set(chunk.value, pos)
      pos += chunk.value.length
    }
  } finally {
    await reader.cancel()
  }
  return output.subarray(0, pos)
}
