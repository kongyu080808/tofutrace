import assert from 'node:assert/strict'
import { test } from 'node:test'
import { spawnSync } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const run = (...args) =>
  spawnSync(process.execPath, ['dist/tofutrace.mjs', ...args], { encoding: 'utf8' })
const args = ['-f', 'examples/Manrope.woff2', '-f', 'examples/Harbor-Core.woff2', 'examples/harbor.json']
test('machine report, output formats and exit status', () => {
  const first = run(...args, '-o', 'json')
  assert.equal(first.status, 1)
  assert.equal(JSON.parse(first.stdout).counts.missing, 6)
  assert.equal(run(...args, '-o', 'chars').stdout, '灯塔港鲸★鯨')
  assert.equal(run(...args, '--no-fail').status, 0)
  assert.equal(run(...args, '-f', 'examples/Harbor-Extra.woff2').status, 0)
  assert.equal(run(...args, '-o', 'oops').status, 2)
  assert.equal(run('--help').status, 0)
})
test('JSON baseline works in paths with spaces and non-ASCII text', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tofutrace '))
  try {
    const baseline = join(dir, '上一次.json')
    const changed = join(dir, '新 版本.json')
    await writeFile(baseline, run(...args, '-o', 'json').stdout)
    await writeFile(changed, '{"<foo>|bar":"🦕"}')
    assert.equal(run(...args, '--baseline', baseline).status, 0)
    const r = run(...args, changed, '--baseline', baseline, '-o', 'markdown')
    assert.equal(r.status, 1)
    assert(r.stdout.includes('U+1F995') && !r.stdout.includes('<foo>') && !r.stdout.includes('U+706F'))
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
