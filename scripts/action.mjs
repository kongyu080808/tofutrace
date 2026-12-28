import { spawnSync } from 'node:child_process'
import { appendFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const env = process.env
const lines = (s) =>
  (s ?? '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
const args = ['--format', 'markdown']
for (const file of lines(env.REVIEW_FONTS)) args.push('--font=' + file)
if (env.REVIEW_COLUMN) args.push('--column=' + env.REVIEW_COLUMN)
if (env.REVIEW_BASELINE) args.push('--baseline=' + env.REVIEW_BASELINE)
if (env.REVIEW_SKIP_PLACEHOLDERS === 'true') args.push('--skip-placeholders')
if (env.REVIEW_FAIL_ON_MISSING === 'false') args.push('--no-fail')
args.push('--', ...lines(env.REVIEW_CATALOGUES))

// Pass user input as argv, never as a shell command. The report stays in
// the step summary, separate from the runner's command-processing stream.
const cli = fileURLToPath(new URL('../src/cli.ts', import.meta.url))
const run = spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', maxBuffer: 1024 * 1024 })
const code = run.status ?? 2
if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, 'result=' + code + '\n')
if (run.stdout && env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, run.stdout + '\n')
if (run.stderr) console.error('TofuTrace input error: ' + run.stderr.replace(/[\r\n]/g, ' '))
if (run.error) console.error('TofuTrace could not run: ' + run.error.code)
console.log('TofuTrace finished with exit code ' + code + '. See the job summary.')
process.exitCode = code
