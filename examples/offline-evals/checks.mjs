import { compareTraces } from 'agent-vcr'
import { traceFromOtelSpans } from 'agent-vcr/adapters/otel'

// These six synthetic exports have a known inventory of two v2 tool spans each.
// A complete export is a prerequisite. Span counts alone cannot establish it in production.
const expected = ['lookup', 'reserve'].map(name => ({name, args: {item: 'A'}}))
const names = calls => calls.map(({name}) => ({name, args: {}}))
const verdict = (a, b) => compareTraces(a, b).ok ? 'PASS' : 'FAIL'
const skip = why => ({order: why, inputs: why, results: why})

export function score(spans) {
  if (!Array.isArray(spans) || spans.length !== 2) return skip('NE:inventory')
  if (spans.some(s => !s?.traceId || !s.spanId || s.attributes?.['gen_ai.operation.name'] !== 'execute_tool'
    || s.attributes['gen_ai.tool.name'] === '(merged tools)') ||
    new Set(spans.map(s => s.spanId)).size !== 2) return skip('NE:invalid')
  let trace
  try {
    trace = traceFromOtelSpans(spans, {missingArguments: 'empty'})
  } catch {
    return skip('NE:invalid')
  }
  const {calls, callMetadata, timestampTies, withoutArguments} = trace
  if (calls.length !== 2) return skip('NE:inventory')
  // Presence is independent of order. A false business result is still present.
  const results = callMetadata.every(m => m.hasResult) ? 'PASS' : 'NE:no_result'
  const order = timestampTies ? 'NE:tie' : verdict(names(expected), names(calls))
  const inputs = timestampTies ? 'NE:tie' : withoutArguments ? 'NE:no_args' : verdict(expected, calls)
  return {order, inputs, results}
}

function valid(r) {
  return r?.version === 1 && typeof r.sample === 'string' && r.sample.length > 0 &&
    typeof r.surface === 'string' && r.surface.length > 0 &&
    ['answered', 'limit'].includes(r.terminal) && Array.isArray(r.steps) &&
    r.steps.every((s, i) => ['lookup', 'reserve'].includes(s?.name) &&
      ['A', 'B'].includes(s.item) && ['ok', 'error'].includes(s.status) &&
      Number.isSafeInteger(s.turn) && s.turn >= 0 && s.turn < 3 &&
      (i === 0 || s.turn >= r.steps[i - 1].turn))
}

const asCall = s => ({name: s.name, args: {item: s.item, turn: s.turn, status: s.status}})

// Comparing one pair at a time also locates an insertion or deletion when lengths differ.
export function compare(base, candidate) {
  if (!valid(base) || !valid(candidate) || base.sample !== candidate.sample) throw Error('Invalid sample')
  const surfaceChanged = base.surface !== candidate.surface
  const terminalChanged = base.terminal !== candidate.terminal
  let step = null
  for (let i = 0; i < Math.max(base.steps.length, candidate.steps.length); i++) {
    const a = base.steps[i], b = candidate.steps[i]
    if (!a || !b || !compareTraces([asCall(a)], [asCall(b)]).ok) {
      step = i + 1
      break
    }
  }
  const result = surfaceChanged ? 'INCOMPARABLE' : step !== null || terminalChanged ? 'DRIFT' : 'MATCH'
  return {result, step, terminalChanged, surfaceChanged}
}
