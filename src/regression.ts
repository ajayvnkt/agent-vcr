import { callsEqual } from './normalize.js'
import { exactSnapshot, parseExactArguments, callIdentity } from './replay-identity.js'
import { parseTraceFileV1 } from './schema.js'
import type { TraceFileV1, ToolCallRecord } from './types.js'

// Refuse silent loss of reserved keys during schema normalization.
export function regressionTrace(input: unknown): TraceFileV1 {
  const raw = exactSnapshot(input)
  const trace = parseTraceFileV1(raw)
  const original = (raw as TraceFileV1).calls
  trace.calls.forEach((c, i) => {
    if (!c.name.trim() || Object.hasOwn(original[i].args ?? {}, '__proto__')) {
      throw Error('Expected a named call without reserved argument keys')
    }
  })
  return trace
}

export function parseRun(text: string): TraceFileV1 {
  return regressionTrace(parseExactArguments(text))
}

export function regressionSnapshot(trace: TraceFileV1): string[] {
  return regressionTrace(trace).calls.map((c, i) => callIdentity(c, i).digest)
}

/** Produce an editable Node test. No trace values are interpolated into executable code. */
export function generateTest(trace: TraceFileV1): string {
  const expected = regressionSnapshot(trace)
  return [
    '// Re-record from the current application with external effects stubbed before each run.',
    "import test from 'node:test'",
    "import assert from 'node:assert/strict'",
    "import { readFile } from 'node:fs/promises'",
    "import { parseRun, regressionSnapshot } from 'agent-vcr'",
    'const expected = ' + JSON.stringify(expected, null, 2),
    "test('tool dispatches match the approved run', async () => {",
    "  const file = process.env.AGENT_VCR_TRACE",
    "  if (!file) throw Error('Set AGENT_VCR_TRACE to a fresh trace file')",
    "  const actual = regressionSnapshot(parseRun(await readFile(file, 'utf8')))",
    "  assert.equal(actual.length, expected.length, 'tool count changed')",
    "  expected.forEach((hash, i) => assert.equal(actual[i], hash, 'tool or arguments changed at step ' + (i + 1)))",
    '})', '',
  ].join('\n')
}

export type TraceJudge = (trace: TraceFileV1) => boolean | Promise<boolean>
export type MutationReport = { caught: string[]; survived: string[]; total: number }

function replacement(x: unknown): unknown {
  if (typeof x === 'number') return x === 0 ? 1 : 0
  if (typeof x === 'string') return x + '-changed'
  if (typeof x === 'boolean') return !x
  if (Array.isArray(x)) return [...x, null]
  return x === null ? 'changed' : null
}

// Generate one change at a time. Report positions, never argument values.
function* variants(calls: ToolCallRecord[]): Generator<[string, ToolCallRecord[]]> {
  if (!calls.length) yield ['unexpected call', [{name: 'unexpected_tool', args: {}}]]
  for (const [i, c] of calls.entries()) {
    const change = (args: ToolCallRecord['args']) => calls.map((v, j) => j === i ? {...c, args} : v)
    const step = 'step ' + (i + 1)
    yield [step + ' omitted', calls.filter((_, j) => i !== j)]
    yield [step + ' repeated', [...calls.slice(0, i), c, ...calls.slice(i)]]
    const next = calls[i + 1]
    if (next && !callsEqual(c, next)) {
      const copy = calls.slice()
      copy.splice(i, 2, next, c)
      yield [step + ' swapped with next', copy]
    }
    for (const [j, key] of Object.keys(c.args).entries()) {
      const label = step + ' argument ' + (j + 1)
      const without = {...c.args}
      delete without[key]
      yield [label + ' omitted', change(without)]
      yield [label + ' changed', change({...c.args, [key]: replacement(c.args[key])})]
    }
  }
}

/** Only an explicit false is a catch. A crashed judge invalidates the experiment. */
export async function testMutations(input: TraceFileV1, judge: TraceJudge, limit = 256): Promise<MutationReport> {
  if (!Number.isSafeInteger(limit) || limit < 1) throw Error('Expected a positive mutation budget')
  const trace = regressionTrace(input)
  if (await judge(exactSnapshot(trace)) !== true) throw Error('Baseline must pass before mutation testing')
  const report: MutationReport = { caught: [], survived: [], total: 0 }
  for (const [name, calls] of variants(trace.calls)) {
    if (++report.total > limit) throw Error('Mutation budget exceeded. Use a smaller trace or increase the API limit.')
    const pass = await judge(exactSnapshot({...trace, calls}))
    if (typeof pass !== 'boolean') throw Error('Judge must return a boolean')
    report[pass ? 'survived' : 'caught'].push(name)
  }
  return report
}
