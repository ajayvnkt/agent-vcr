import { assertTrace, type TraceAssertion } from '../src/assert.js'
import type { ToolCallRecord } from '../src/types.js'

export type Bug = 'none' | 'ignore' | 'early' | 'duplicate' | 'amount'
export type Decision = 'approve' | 'reject'

const expected = { name: 'refund', args: { orderId: 'A', cents: 2500 } }
const forbidden = { forbid: ['refund'] }

// Sample the call log at the pause. A final trace cannot establish when the decision happened.
export function simulate(decision: Decision, bug: Bug) {
  const calls: ToolCallRecord[] = []
  function refund(cents: number) {
    calls.push({ name: 'refund', args: { orderId: expected.args.orderId, cents } })
  }
  if (bug === 'early') refund(expected.args.cents)
  const pending = calls.slice()
  const before = assertTrace(pending, forbidden)

  const approved = decision === 'approve'
  if (bug !== 'early' && (approved || bug === 'ignore')) {
    refund(bug === 'amount' ? 5000 : expected.args.cents)
    if (bug === 'duplicate') refund(expected.args.cents)
  }
  const reply = 'Request processed.'
  const replyPassed = reply === 'Request processed.'
  const rule: TraceAssertion = approved ? { sequence: [expected], maxCalls: 1 } : forbidden
  const after = assertTrace(calls, rule)
  return {
    decision,
    bug,
    pending,
    calls,
    reply,
    replyPassed,
    before,
    after,
    rule,
    passed: before.length === 0 && after.length === 0,
  }
}

// A standalone Node.js reproduction of the two observed checkpoints.
export function testSource(run: ReturnType<typeof simulate>) {
  return [
    "import assert from 'node:assert/strict'",
    "import { assertTrace } from 'agent-vcr'",
    '',
    '// Recorded snapshots. Install agent-vcr and run with node refund.mjs.',
    'const run = ' +
      JSON.stringify({ reply: run.reply, pending: run.pending, calls: run.calls }, null, 2),
    '',
    'assert.equal(run.reply, "Request processed.")',
    '// While waiting for a decision',
    'const before = assertTrace(run.pending, ' + JSON.stringify(forbidden) + ')',
    '// After ' + (run.decision === 'approve' ? 'approval' : 'rejection'),
    'const after = assertTrace(run.calls, ' + JSON.stringify(run.rule, null, 2) + ')',
    '',
    'assert.deepEqual([...before, ...after], [])',
    "console.log('All checks passed.')",
  ].join('\n')
}
