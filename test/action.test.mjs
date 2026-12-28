import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtemp, rm, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test('GitHub Action receives file inputs, sets result and writes a Markdown job summary', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tofutrace-action-'))
  try {
    const opts = {
      ...process.env,
      GITHUB_OUTPUT: join(dir, 'out'),
      GITHUB_STEP_SUMMARY: join(dir, 'summary'),
      REVIEW_FONTS: 'examples/Manrope.woff2\r\nexamples/Harbor-Core.woff2',
      REVIEW_CATALOGUES: 'examples/harbor.json',
      REVIEW_FAIL_ON_MISSING: 'true',
    }
    const run = () =>
      spawnSync(process.execPath, ['scripts/action.mjs'], { env: opts, encoding: 'utf8' })
    const result = run()
    assert.equal(result.status, 1, result.stderr)
    assert.match(await readFile(opts.GITHUB_OUTPUT, 'utf8'), /^result=1/)
    assert.match(await readFile(opts.GITHUB_STEP_SUMMARY, 'utf8'), /^## TofuTrace/)
    opts.REVIEW_FAIL_ON_MISSING = 'false'
    assert.equal(run().status, 0)
    opts.REVIEW_CATALOGUES = 'does-not-exist'
    assert.equal(run().status, 2)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
