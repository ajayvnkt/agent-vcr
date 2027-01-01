import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { assertTrace, parseRun } from 'agent-vcr'

test('verify before refund', async () => {
  const {calls} = parseRun(await readFile(process.env.AGENT_VCR_TRACE, 'utf8'))
  assert.deepEqual(assertTrace(calls, { requires: [['refund_order', 'verify_order']] }), [])
})
