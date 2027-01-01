import {expect, it} from 'vitest'
import {readFileSync, mkdtempSync, writeFileSync, rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {spawnSync} from 'node:child_process'
import {formatPullRequest, runCheck} from '../src/index.js'

it('a review-only comment never announces a pass', async () => {
  const r = await runCheck('examples/check-suite/suite.json')
  r.verdict = 'review'
  r.scenarios[0].status = 'review'
  r.counts.pass--
  r.counts.review++
  expect(formatPullRequest(r), 'review headline advertised success').not.toContain('checks passed')
})

it('invalid suites still prepare an update to replace any stale PR success', () => {
  const action = readFileSync('action.yml','utf8')
  const branch = action.split('# No report means')[1].split('    - name: Upload')[0]
  expect(branch, 'missing unreadable-suite comment').toContain('comment.md')
  expect(branch).toContain('<!-- agent-vcr:check -->')
})

it('a file without Node tests is an invalid experiment', () => {
  const dir = mkdtempSync(join(tmpdir(),'vcr-blank-'))
  try {
    const blank = join(dir,'empty.mjs')
    writeFileSync(blank, '')
    const trace = join(dir,'base.json')
    writeFileSync(trace,'{"version":1,"calls":[]}')
    const run = spawnSync(process.execPath,['dist/cli.js','mutate',trace,'--test',blank],{encoding:'utf8'})
    expect(run.status,'empty test file incorrectly scored').toBe(2)
    expect(run.stdout).toBe('')
  } finally { rmSync(dir,{recursive:true,force:true}) }
},15000)
