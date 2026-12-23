import { describe, expect, it } from 'vitest'
import { traceFromOtelSpans } from '../src/adapters/otel.js'

describe('OpenTelemetry GenAI 2026 conventions and concurrent timestamp ties', () => {
  it('captures gen_ai.tool.call.id, gen_ai.tool.call.result, and gen_ai.agent metadata', () => {
    const spans = [
      {
        name: 'execute_tool lookup_order',
        traceId: 'abc123',
        spanId: 'sp1',
        startTimeUnixNano: '1700000000000000100',
        attributes: {
          'gen_ai.operation.name': 'execute_tool',
          'gen_ai.tool.name': 'lookup_order',
          'gen_ai.tool.call.id': 'call_01',
          'gen_ai.tool.call.arguments': '{"order_id":"ORD-1"}',
          'gen_ai.tool.call.result': '{"status":"delivered"}',
          'gen_ai.agent.name': 'support_agent',
          'gen_ai.agent.id': 'agent-42',
        },
      },
    ]
    const res = traceFromOtelSpans(spans)
    expect(res.calls).toHaveLength(1)
    expect(res.calls[0]?.name).toBe('lookup_order')
    expect(res.timestampTies).toBe(0)
    expect(res.callMetadata).toEqual([
      {
        callId: 'call_01',
        agentName: 'support_agent',
        agentId: 'agent-42',
        hasResult: true,
      },
    ])
  })

  it('flags concurrent execute_tool spans sharing identical start timestamps', () => {
    const spans = [
      {
        name: 'execute_tool read_a',
        traceId: 't1',
        spanId: 's1',
        startTimeUnixNano: '1700000000000000500',
        attributes: {
          'gen_ai.operation.name': 'execute_tool',
          'gen_ai.tool.name': 'read_a',
          'gen_ai.tool.call.arguments': '{"k":1}',
        },
      },
      {
        name: 'execute_tool read_b',
        traceId: 't1',
        spanId: 's2',
        startTimeUnixNano: '1700000000000000500',
        attributes: {
          'gen_ai.operation.name': 'execute_tool',
          'gen_ai.tool.name': 'read_b',
          'gen_ai.tool.call.arguments': '{"k":2}',
        },
      },
    ]
    const res = traceFromOtelSpans(spans)
    expect(res.calls.map((c) => c.name)).toEqual(['read_a', 'read_b'])
    expect(res.timestampTies).toBe(1)
    expect(res.callMetadata[0]?.hasResult).toBe(false)
  })

  it('example test-only audit consumer gates order-sensitive checks on timestampTies, missing result, or missing agent name', () => {
    // Test-only illustration of how a downstream auditor can consume OtelTraceResult metadata.
    // This establishes adapter metadata usability, not production enforcement.
    const auditDecision = (spans: unknown[]) => {
      const res = traceFromOtelSpans(spans)
      const orderVerified = res.calls.map((c) => c.name).join('->') === 'auth_check->transfer'
      const allHaveResults = res.callMetadata.every((m) => m.hasResult)
      const allHaveAgent = res.callMetadata.every((m) => typeof m.agentName === 'string' && m.agentName.length > 0)
      if (!orderVerified) return { status: 'FAIL', reason: 'order_violation' }
      if (res.timestampTies > 0) return { status: 'REVIEW_REQUIRED', reason: 'ambiguous_concurrent_order' }
      if (!allHaveResults || !allHaveAgent) return { status: 'REVIEW_REQUIRED', reason: 'incomplete_otel_metadata' }
      return { status: 'PASS', reason: 'verified' }
    }

    const tiedSpans = [
      {
        name: 'execute_tool auth_check', traceId: 't2', spanId: 'a1', startTimeUnixNano: '1700000000000000900',
        attributes: { 'gen_ai.operation.name': 'execute_tool', 'gen_ai.tool.name': 'auth_check', 'gen_ai.tool.call.arguments': '{}', 'gen_ai.tool.call.result': '{"ok":true}', 'gen_ai.agent.name': 'ops' },
      },
      {
        name: 'execute_tool transfer', traceId: 't2', spanId: 'a2', startTimeUnixNano: '1700000000000000900',
        attributes: { 'gen_ai.operation.name': 'execute_tool', 'gen_ai.tool.name': 'transfer', 'gen_ai.tool.call.arguments': '{"amt":50}', 'gen_ai.tool.call.result': '{"done":true}', 'gen_ai.agent.name': 'ops' },
      },
    ]
    expect(auditDecision(tiedSpans)).toEqual({ status: 'REVIEW_REQUIRED', reason: 'ambiguous_concurrent_order' })

    const orderedNoResult = [
      { ...tiedSpans[0], startTimeUnixNano: '1700000000000000900' },
      { ...tiedSpans[1], startTimeUnixNano: '1700000000000000950', attributes: { 'gen_ai.operation.name': 'execute_tool', 'gen_ai.tool.name': 'transfer', 'gen_ai.tool.call.arguments': '{"amt":50}', 'gen_ai.agent.name': 'ops' } },
    ]
    expect(auditDecision(orderedNoResult)).toEqual({ status: 'REVIEW_REQUIRED', reason: 'incomplete_otel_metadata' })

    // Missing agent name ONLY (strictly ordered timestamps and gen_ai.tool.call.result present)
    const orderedMissingAgentOnly = [
      { ...tiedSpans[0], startTimeUnixNano: '1700000000000000900' },
      { ...tiedSpans[1], startTimeUnixNano: '1700000000000000950', attributes: { 'gen_ai.operation.name': 'execute_tool', 'gen_ai.tool.name': 'transfer', 'gen_ai.tool.call.arguments': '{"amt":50}', 'gen_ai.tool.call.result': '{"done":true}' } },
    ]
    expect(auditDecision(orderedMissingAgentOnly)).toEqual({ status: 'REVIEW_REQUIRED', reason: 'incomplete_otel_metadata' })

    const cleanOrdered = [
      { ...tiedSpans[0], startTimeUnixNano: '1700000000000000900' },
      { ...tiedSpans[1], startTimeUnixNano: '1700000000000000950' },
    ]
    expect(auditDecision(cleanOrdered)).toEqual({ status: 'PASS', reason: 'verified' })
  })
})
