import assert from 'node:assert/strict'
import { test } from 'node:test'
import { generateText, tool } from 'ai'
import { MockLanguageModelV4 } from 'ai/test'
import { z } from 'zod'
import { captureTools } from 'agent-vcr'

for (const approved of [true, false]) {
  test('Vercel AI SDK · ' + (approved ? 'executes' : 'waits for approval'), async () => {
    const capture = captureTools()
    const tools = capture.vercel({
      refund: tool({
        inputSchema: z.object({ orderId: z.string() }),
        needsApproval: !approved,
        execute: async () => 'simulated',
      }),
    })
    const model = new MockLanguageModelV4({
      doGenerate: {
        content: [{type:'tool-call', toolName:'refund', toolCallId:'call-1', input:'{"orderId":"A"}'}],
        finishReason: {unified:'tool-calls', raw:undefined},
        usage: { inputTokens: { total: 1 }, outputTokens: { total: 1 } },
        warnings: [],
      },
    })
    const result = await generateText({model, tools, prompt:'Refund order A.'})
    assert.equal(result.toolCalls.length, 1)
    assert.deepEqual(capture.trace().calls, approved ? [{name:'refund',args:{orderId:'A'}}] : [])
  })
}
