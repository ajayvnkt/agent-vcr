import { describe, expect, it } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assertTrace, diagnoseArguments, type TraceFileV1, type ToolCallRecord } from '../src/index.js'

const verify = { name: 'verifyOrder', args: { orderId: 'A' } }
const refund = { name: 'refund', args: { orderId: 'A', cents: 2500 } }
const literal = { name: 'verifyOrder', args: { orderId: "{{ 'A' }}" } }
const trace = (...calls: ToolCallRecord[]): TraceFileV1 => ({ version: 1, calls })
const good = trace(verify, { name: 'readPolicy', args: {} }, refund)
const judge = ({ calls }: TraceFileV1) =>
  assertTrace(calls, { sequence: [verify, refund] }).length === 0 &&
  calls.filter(c => c.name === 'refund').length === 1

// Promptfoo #13490, e731946. The approved run has an optional readPolicy step.
describe('refund diagnosis', () => {
  it('isolates the literal ID only when its correction suffices', async () => {
    const bad = trace(literal, refund)
    const result = await diagnoseArguments(good, bad, judge)
    expect(result).toEqual({
      status: 'isolated', unalignedTools: ['readPolicy'],
      trials: [{ step: 1, tool: 'verifyOrder', argument: 'orderId', change: 'changed', passes: true }],
    })
    expect(literal.args.orderId).toBe("{{ 'A' }}")
    expect((await diagnoseArguments(good, bad)).status).toBe('no-single-fix')
  })

  it('never accumulates repairs across two independent failures', async () => {
    const bad = trace(literal, { name: 'refund', args: { orderId: 'A', cents: 1 } })
    const result = await diagnoseArguments(good, bad, judge)
    expect(result.trials.map(t => [t.step, t.argument, t.passes])).toEqual([[1, 'orderId', false], [2, 'cents', false]])
    expect(result.status).toBe('no-single-fix')
  })

  it.each([
    [trace({ name: 'verifyOrder', args: {} }, refund), 1, 'orderId'],
    [trace(verify, { name: 'refund', args: { cents: 2500 } }), 2, 'orderId'],
    [trace(verify, { name: 'refund', args: { orderId: 'A' } }), 2, 'cents'],
  ] as const)('restores a missing argument in case %#', async (candidate, step, argument) => {
    const result = await diagnoseArguments(good, candidate, judge)
    expect(result.trials).toMatchObject([{ step, argument, change: 'missing', passes: true }])
  })

  it('accepts a retry and never invents fixes for late, absent or duplicated calls', async () => {
    const retry = trace({ name: 'verifyOrder', args: {} }, verify, refund)
    expect(await diagnoseArguments(good, retry, judge)).toMatchObject({ status: 'passed', trials: [] })
    for (const run of [trace(refund, verify), trace(refund), trace(), trace(verify, refund, refund)]) {
      expect(await diagnoseArguments(good, run, judge)).toMatchObject({ status: 'no-single-fix', trials: [] })
    }
  })
})

const read = (args: Record<string, unknown>) => ({ name: 'read', args })
it('matches occurrences, treats objects as units and skips ambiguous counts', async () => {
  const one = read({ a: { x: 1, y: 2 } })
  const two = read({ a: { x: 2, y: 2 } })
  const base = trace(one, two)
  const bad = trace(read({ a: { y: 2, x: 1 } }), one)
  expect((await diagnoseArguments(base, bad)).trials).toEqual([
    { step: 2, tool: 'read', argument: 'a', change: 'changed', passes: true },
  ])
  expect(await diagnoseArguments(base, trace(two))).toEqual({
    status: 'no-single-fix', trials: [], unalignedTools: ['read'],
  })
  const extra = await diagnoseArguments(trace(one), trace(read({ ...one.args, constructor: null })))
  expect(extra.trials).toMatchObject([{ change: 'extra', argument: 'constructor', passes: true }])
})

it('reports alternative fixes and isolates even a mutating async judge', async () => {
  const base = trace(read({ a: 1, b: 1 }))
  const bad = trace(read({ a: 0, b: 0 }))
  const result = await diagnoseArguments(base, bad, async t => {
    const { a, b } = t.calls.pop()!.args
    return a === 1 || b === 1
  })
  expect(result.status).toBe('multiple')
  expect(result.trials.map(t => t.passes)).toEqual([true, true])
  expect(base.calls).toHaveLength(1)
  expect(bad.calls).toHaveLength(1)
})

it('aborts on invalid baselines, bad judges and exhausted budgets', async () => {
  const bad = trace(literal, refund)
  await expect(diagnoseArguments(good, bad, () => false)).rejects.toThrow('Baseline')
  await expect(diagnoseArguments(good, bad, t => t.calls.length === 3 ? true : null as any)).rejects.toThrow('boolean')
  await expect(diagnoseArguments(good, bad, () => { throw Error('offline') })).rejects.toThrow('offline')
  await expect(diagnoseArguments(good, bad, judge, 0)).rejects.toThrow('budget')
  await expect(diagnoseArguments(good, trace(read({}), {name:'refund', args:{}}), judge, 1)).rejects.toThrow('budget')
})

it('keeps the failing CLI exit code even when the diagnosis finds a repair', () => {
  const dir = mkdtempSync(join(tmpdir(), 'diagnose-'))
  const base = join(dir, 'base.json'), bad = join(dir, 'bad.json'), test = join(dir, 'judge.test.mjs')
  const cli = (...args: string[]) => spawnSync(process.execPath, ['dist/cli.js', 'diagnose', base, ...args], {encoding:'utf8'})
  try {
    writeFileSync(base, JSON.stringify(good))
    writeFileSync(bad, JSON.stringify(trace(literal, refund)))
    expect(cli(base).status).toBe(0)
    expect(cli(bad).status).toBe(1)
    writeFileSync(test, [
      "import test from 'node:test'", "import assert from 'node:assert/strict'", "import {readFileSync} from 'node:fs'",
      "const t = JSON.parse(readFileSync(process.env.AGENT_VCR_TRACE))",
      "test('id', () => assert.equal(t.calls[0].args.orderId, 'A'))",
    ].join('\n'))
    const run = cli(bad, '--test', test)
    expect(run.status, run.stderr).toBe(1)
    expect(JSON.parse(run.stdout).status).toBe('isolated')
    expect(run.stdout).not.toContain(literal.args.orderId)
    writeFileSync(test, "import test from 'node:test'; test.skip('skipped', () => {})")
    expect(cli(bad, '--test', test).status).toBe(2)
  } finally { rmSync(dir, {recursive:true, force:true}) }
}, 30000)
