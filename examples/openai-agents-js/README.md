# Did the agent issue a refund after you said no?

The assistant replies "Request processed." whether you approve the refund or reject it.
A test that checks only this reply passes even if the refund goes through both times.

This example runs the [OpenAI Agents SDK for JavaScript](https://github.com/openai/openai-agents-js) with a scripted model and an in-memory refund tool. The SDK pauses for approval and resumes after a decision. [Agent VCR](https://github.com/ajayvnkt/agent-vcr) checks the actual calls recorded inside the tool. No API key, payment service or model downloads are needed. SDK tracing is disabled.

## Try it in a minute

Use Node.js 24 or 26. From the repository root, run

```sh
cd examples/openai-agents-js
npm ci --ignore-scripts
npm test
```

Installation needs registry access. Both tests then run offline.

| Checkpoint | Expected tool executions |
| --- | --- |
| Waiting for a decision | None |
| Approved and resumed | One refund of 2,500 cents for order A |
| Rejected and resumed | None |

## Make the test catch a bug

In `approval.test.mjs`, change just the rejection branch from `else pending.state.reject(request);` to `else pending.state.approve(request);` and rerun `npm test`.

The final text still matches. The rejection test fails with `forbidden tool "refund" was called at index 0`. Restore the original line to get two passing tests again.

## Adapt it

Keep the tool stub and substitute your own approval policy. Record only sanitized inputs. Use a separate calls array per run. The test inspects the actual pause and the resumed run, so it has evidence that a final transcript alone lacks. It checks this workflow with a scripted decision. It does not authenticate a human approver or verify a real payment.
