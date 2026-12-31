import { describe, expect, it } from 'vitest'
import { assertTrace } from '../src/assert.js'
import { safeParseTraceFileV1 } from '../src/schema.js'
import type { ToolCallRecord } from '../src/types.js'

const verify = { name: 'verifyOrder', args: { orderId: 'A' } }
const refund = { name: 'refund', args: { orderId: 'A', cents: 2500 } }
const incomplete = { name: 'verifyOrder' }

// The original Promptfoo example checks the arguments, order and refund count.
function violations(calls: ToolCallRecord[]) {
  return [
    ...assertTrace(calls, { sequence: [verify, refund], requires: [['refund', 'verifyOrder']] }),
    ...assertTrace(calls.filter(call => call.name === 'refund'), { maxCalls: 1 }),
  ].map(failure => failure.kind)
}

describe('refund sequence with incomplete tool arguments', () => {
  const cases = [
    { label: 'missing verification ID', calls: [incomplete, refund], expected: ['sequence'] },
    { label: 'missing refund ID', calls: [verify, { name: 'refund', args: { cents: 2500 } }], expected: ['sequence'] },
    { label: 'missing amount', calls: [verify, { name: 'refund', args: { orderId: 'A' } }], expected: ['sequence'] },
    { label: 'valid retry before refund', calls: [incomplete, verify, refund], expected: [] },
    { label: 'retry too late', calls: [incomplete, refund, verify], expected: ['sequence'] },
  ]

  it.each(cases)('parsed trace: $label', ({ calls, expected }) => {
    const parsed = safeParseTraceFileV1({ version: 1, calls })
    if (!parsed.success) throw parsed.error
    expect(violations(parsed.data.calls)).toEqual(expected)
  })

  it.each(cases)('direct JavaScript input: $label', ({ calls, expected }) => {
    // JavaScript callers can pass saved calls directly without applying schema defaults.
    expect(violations(JSON.parse(JSON.stringify(calls)))).toEqual(expected)
  })
})
