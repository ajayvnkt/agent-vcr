/** @fileoverview Test which single argument restorations make a rejected trace pass. */
import { callsEqual, stableStringify } from './normalize.js'
import { regressionTrace, type TraceJudge } from './regression.js'
import { exactSnapshot } from './replay-identity.js'
import type { TraceFileV1 } from './types.js'

export type ArgumentTrial = {
  step: number
  tool: string
  argument: string
  change: 'missing' | 'extra' | 'changed'
  passes: boolean
}

export type ArgumentDiagnosis = {
  status: 'passed' | 'isolated' | 'multiple' | 'no-single-fix'
  trials: ArgumentTrial[]
  unalignedTools: string[]
}

function positions(trace: TraceFileV1) {
  const index = new Map<string, number[]>()
  trace.calls.forEach(({ name }, i) => {
    if (!index.has(name)) index.set(name, [])
    index.get(name)!.push(i)
  })
  return index
}

/** Pair the nth call of each tool only when counts agree. Never edit call order or combine fixes. */
export async function diagnoseArguments(
  baseline: TraceFileV1, candidate: TraceFileV1, judge?: TraceJudge, limit = 256,
): Promise<ArgumentDiagnosis> {
  if (!Number.isSafeInteger(limit) || limit < 1) throw Error('Expected a positive diagnosis budget')
  const approved = regressionTrace(baseline)
  const actual = regressionTrace(candidate)
  const test = judge ?? ((t: TraceFileV1) => t.calls.length === approved.calls.length &&
    t.calls.every((call, i) => callsEqual(call, approved.calls[i])))
  async function passes(trace: TraceFileV1) {
    const result = await test(exactSnapshot(trace))
    if (typeof result !== 'boolean') throw Error('Judge must return a boolean')
    return result
  }

  if (!await passes(approved)) throw Error('Baseline must pass before diagnosis')
  if (await passes(actual)) return { status: 'passed', trials: [], unalignedTools: [] }

  const before = positions(approved)
  const after = positions(actual)
  const names = new Set([...before.keys(), ...after.keys()])
  const unalignedTools = [...names].filter(name => before.get(name)?.length !== after.get(name)?.length)
  const trials: ArgumentTrial[] = []
  for (const [tool, steps] of after) {
    const reference = before.get(tool)
    if (reference?.length !== steps.length) continue
    for (const [n, i] of steps.entries()) {
      const expected = approved.calls[reference[n]].args
      const current = actual.calls[i].args
      for (const argument of new Set([...Object.keys(expected), ...Object.keys(current)])) {
        const change = !Object.hasOwn(current, argument) ? 'missing' :
          !Object.hasOwn(expected, argument) ? 'extra' : 'changed'
        if (change === 'changed' && stableStringify(expected[argument]) === stableStringify(current[argument])) continue
        if (trials.length >= limit) throw Error('Diagnosis budget exceeded')
        const args = { ...current }
        if (change === 'extra') delete args[argument]
        else args[argument] = expected[argument]
        const calls = actual.calls.slice()
        calls[i] = { name: tool, args }
        trials.push({ step: i + 1, tool, argument, change, passes: await passes({ ...actual, calls }) })
      }
    }
  }
  const count = trials.filter(trial => trial.passes).length
  return { status: count === 0 ? 'no-single-fix' : count === 1 ? 'isolated' : 'multiple', trials, unalignedTools }
}
