import assert from 'node:assert/strict'
import test from 'node:test'
import adk from './adk.json' with {type: 'json'}
import runs from './openai.json' with {type: 'json'}
import baseline from './baseline.json' with {type: 'json'}
import { compare, score } from './checks.mjs'

const expected = {
  ok: ['PASS', 'PASS', 'PASS'],
  reversed: ['FAIL', 'FAIL', 'PASS'],
  wrong_item: ['PASS', 'FAIL', 'PASS'],
  redacted: ['PASS', 'NE:no_args', 'NE:no_result'],
  no_result: ['PASS', 'PASS', 'NE:no_result'],
  tied: ['NE:tie', 'NE:tie', 'PASS'],
}
assert.deepEqual(Object.keys(adk).sort(), Object.keys(expected).sort())
for (const [id, [order, inputs, results]] of Object.entries(expected)) {
  test('ADK ' + id, () => {
    for (const spans of [adk[id], [...adk[id]].reverse()]) {
      assert.deepEqual(score(spans), {order, inputs, results})
    }
  })
}

test('incomplete, merged or mixed exports are unscorable', () => {
  assert.equal(score(adk.ok.slice(1)).order, 'NE:inventory')
  for (const change of [
    s => {s[0].traceId = 'b'.repeat(32)},
    s => {s[0].spanId = s[1].spanId},
    s => {delete s[0].startTimeUnixNano},
    s => {s[0].attributes['gen_ai.tool.name'] = '(merged tools)'},
    s => {s[0].attributes['gen_ai.tool.call.arguments'] = '{'},
  ]) {
    const spans = structuredClone(adk.ok)
    change(spans)
    assert.equal(score(spans).order, 'NE:invalid')
  }
})

const divergent = {ok: null, quoted: null, mixed_quotes: null, reversed: 1, omitted: 1, wrong_item: 2,
  same_turn: 2, error: 2, limit: null, answer_wins: 2}
assert.deepEqual(Object.keys(runs).sort(), Object.keys(divergent).sort())
for (const [id, step] of Object.entries(divergent)) {
  test('Evals ' + id, () => {
    const terminalChanged = id === 'limit'
    assert.equal(runs[id].is_correct, !terminalChanged)
    assert.deepEqual(compare(baseline, runs[id]), {
      result: step || terminalChanged ? 'DRIFT' : 'MATCH', step, terminalChanged, surfaceChanged: false,
    })
    assert.ok(!JSON.stringify(runs[id]).includes('raw fixture output'))
  })
}

test('reject invalid records and keep surface drift distinct', () => {
  for (const bad of [{version: 2}, {sample: 'other'}, {steps: [{}]}, {terminal: null}, {surface: ''}]) {
    assert.throws(() => compare(baseline, {...runs.ok, ...bad}), /Invalid sample/)
  }
  assert.deepEqual(compare(baseline, {...runs.reversed, surface: 'toy-v2', terminal: 'limit'}),
    {result: 'INCOMPARABLE', step: 1, terminalChanged: true, surfaceChanged: true})
  assert.equal(compare(baseline, {...runs.ok, surface: 'toy-v2'}).result, 'INCOMPARABLE')
})
