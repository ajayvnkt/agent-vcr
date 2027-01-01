# Agent VCR playground

The browser runs Agent VCR's `assertTrace` on a scripted refund flow. It uses an in-memory tool, so no account, model, real payment, telemetry or external service is involved. The [OpenAI Agents SDK example](../examples/openai-agents-js) demonstrates the same approval checkpoints with an SDK runner.

From the repository root, use Node.js 24 and run

```sh
npm ci
npm run build:playground
npm test -- tests/playground.test.ts
```

Open `playground/dist/index.html` directly. The adjacent lab.html provides six mutations and a two-file comparison. Each standalone HTML file includes the engine, interface and artwork and works offline. The build uses the existing TypeScript assertion source. It does not change the npm package's runtime dependencies or distribution.

## Try the demo

1. Start with **Reject** and **Ignore rejection**. The text check passes and the tool check fails.
2. Turn off **Inject a bug**, then press **Run test**. The reply stays identical and the refund disappears.
3. Choose **Approve**, enable **Refund before decision** and run again. The final call list matches a legitimate refund. The snapshot taken while approval was pending reveals the early action.
4. Try duplicate or wrong-amount refunds with **Approve**. These faults only affect approved transactions. A checked rejection can still pass with either enabled.

The JSON view is a diagnostic report including both checkpoints, the decision and any assertion failures. It is not a single Agent VCR trace file. The Test code tab reproduces the observed snapshots as a Node.js assertion. Save the copied code as `refund.mjs` in a separate project with `agent-vcr@0.5.0` installed and run `node refund.mjs`. A failing run exits with an assertion error by design.

This is a teaching example. A real integration needs trustworthy approval events and complete tool instrumentation. The assertion cannot observe unrecorded activity.
