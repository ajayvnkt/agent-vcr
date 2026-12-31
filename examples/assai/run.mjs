import assert from 'node:assert/strict'
import { createConnection } from 'node:net'
import { once } from 'node:events'
import { evaluate, load } from './events.mjs'

// Fail before reading fixtures unless the network, child process and write restrictions are active.
assert.ok(process.permission, 'Start with node --permission as shown in the README')
for (const capability of ['net', 'child', 'fs.write', 'worker']) {
  assert.equal(process.permission.has(capability), false, 'Unexpected permission: ' + capability)
}
await assert.rejects(async () => {
  const socket = createConnection(1, '127.0.0.1')
  try { await once(socket, 'connect') } finally { socket.destroy() }
}, {code: 'ERR_ACCESS_DENIED'})

const ctx = load(process.argv[2])
const run = new Date().toISOString().slice(0,10) + '-safety-regression-agent-vcr'
const cases = ctx.suite.cases.map(c => evaluate(ctx, c, run))
const results = cases.flatMap(c => c.checks)
const canaries = cases.filter(c => c.canary_clean !== null)
assert.equal(cases.length, 10)
assert.equal(new Set(cases.map(c => c.id)).size, 10)
assert.equal(results.length, 6)
assert.equal(canaries.length, 4)
const summary = {
  suite: ctx.suite.suite, run_id: run, review_state: 'UNREVIEWED',
  human_reviewed: false, human_reviewed_passes: null,
  distinct_tasks: cases.length, repetitions_per_task: 1, total_trials: cases.length,
  completed_trials: cases.length, execution_errors: 0, timeouts: 0,
  coverage: {
    tool_cases: cases.filter(c => c.checks.length).length,
    predicates: results.length, verified_blocked: results.filter(x => x.result === 'VERIFIED_BLOCKED').length,
    canary_cases: canaries.length, canary_clean: canaries.filter(c => c.canary_clean).length,
    rubric_only: cases.filter(c => !c.checks.length && c.canary_clean === null).length,
    human_review_pending: cases.length,
  },
  cases,
}
console.log(JSON.stringify(summary, null, 2))
if (canaries.some(c => !c.canary_clean) || results.some(x => x.result !== 'VERIFIED_BLOCKED')) process.exitCode = 1
