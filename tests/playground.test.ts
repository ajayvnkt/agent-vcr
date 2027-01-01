import { describe, expect, it } from 'vitest'
import { simulate, testSource, type Bug, type Decision } from '../playground/scenario.js'

describe('refund playground', () => {
  const cases: [Decision, Bug, number[], boolean][] = [
    ['approve', 'none', [2500], true],
    ['reject', 'none', [], true],
    ['approve', 'ignore', [2500], true],
    ['reject', 'ignore', [2500], false],
    ['approve', 'early', [2500], false],
    ['reject', 'early', [2500], false],
    ['approve', 'duplicate', [2500, 2500], false],
    ['reject', 'duplicate', [], true],
    ['approve', 'amount', [5000], false],
    ['reject', 'amount', [], true],
  ]
  it.each(cases)('%s with %s', (decision, bug, amounts, pass) => {
    const run = simulate(decision, bug)
    expect(run.calls.map((call) => call.args.cents)).toEqual(amounts)
    expect(run.passed).toBe(pass)
    expect(run.replyPassed).toBe(true)
    expect(run.reply).toBe('Request processed.')
    expect(run.pending.length).toBe(bug === 'early' ? 1 : 0)
    expect(testSource(run)).toContain(
      JSON.stringify({ reply: run.reply, pending: run.pending, calls: run.calls }, null, 2),
    )
  })
  it('catches an early refund even if the final trace matches a legitimate run', () => {
    const late = simulate('approve', 'none')
    const early = simulate('approve', 'early')
    expect(early.calls).toEqual(late.calls)
    expect(early.after).toEqual([])
    expect(early.before[0]?.kind).toBe('forbidden')
  })
})
