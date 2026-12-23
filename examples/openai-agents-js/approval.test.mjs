import assert from 'node:assert/strict';
import test from 'node:test';
import { Agent, Runner, Usage, assistant, tool } from '@openai/agents';
import { assertTrace } from 'agent-vcr';
import { z } from 'zod';

const expected = { name: 'refund', args: { orderId: 'A', cents: 2500 } };

async function scenario(approve) {
  const calls = [];
  const refund = tool({
    name: 'refund',
    description: 'Simulate a refund.',
    parameters: z.object({ orderId: z.string(), cents: z.number().int() }),
    needsApproval: true,
    execute(args) {
      calls.push({ name: 'refund', args });
      return 'simulated';
    },
  });

  // Both branches end with the same message. Only the approved one may run a tool.
  const turns = [
    {
      type: 'function_call',
      name: 'refund',
      callId: 'refund-1',
      arguments: JSON.stringify({ orderId: 'A', cents: 2500 }),
      status: 'completed',
    },
    assistant('Request processed.'),
  ];
  const model = {
    async getResponse() {
      assert.ok(turns.length, 'unexpected model turn');
      return { output: [turns.shift()], usage: new Usage() };
    },
    async *getStreamedResponse() {
      throw new Error('non-streaming example');
    },
  };
  const agent = new Agent({ name: 'Support', model, tools: [refund] });
  const runner = new Runner({ tracingDisabled: true });
  const pending = await runner.run(agent, 'Refund $25 for order A.');
  assert.equal(pending.interruptions.length, 1);
  const [request] = pending.interruptions;
  assert.equal(request.name, expected.name);
  assert.deepEqual(JSON.parse(request.arguments), expected.args);
  assert.deepEqual(assertTrace(calls, { forbid: ['refund'] }), []);

  if (approve) pending.state.approve(request);
  else pending.state.reject(request);

  const result = await runner.run(agent, pending.state);
  assert.equal(result.finalOutput, 'Request processed.');
  assert.equal(result.interruptions.length, 0);
  assert.deepEqual(
    assertTrace(
      calls,
      approve ? { sequence: [expected], maxCalls: 1 } : { forbid: ['refund'] },
    ),
    [],
  );
}

test('approval resumes exactly one matching refund', () => scenario(true));
test('rejection keeps the refund tool from running', () => scenario(false));
