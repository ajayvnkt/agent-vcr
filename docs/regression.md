# From a tool run to a regression test

Use synthetic data and a fresh recorder per scenario. Build the CLI with `npm ci && npm run build` in this checkout, or install `agent-vcr@0.5.1` in your application. Node 22+ is recommended. The mutation runner needs Node's test reporter support (tested from 18.20.8).

## Capture execution

```js
import { captureTools, saveTraceFile } from 'agent-vcr'

const capture = captureTools()
// OpenAI Agents JS: wrap the options before passing them to tool().
const refund = tool(capture.openai(refundOptions))
// Or in Vercel AI SDK, pass the wrapped tool map into generateText().
const tools = capture.vercel({ refund: refundTool })

// After your runner finishes, write a fresh, private path.
await saveTraceFile('current.json', capture.trace())
```

Both wrappers record entry into a local execute callback. Wrap plain tool objects with JSON object input. Exclude provider-hosted tools. Private parameters, non-JSON values, invalid inputs or runtime failures need deliberate handling. An attempted call is recorded even if it throws. This does not prove success, approval or backend effects. Concurrent calls are ordered by entry into the wrapper. V1 omits results and timing.

Run the [OpenAI](../examples/regression/openai.test.mjs) and [Vercel](../examples/regression/vercel.test.mjs) examples with scripted models and no account. In a separate directory with Node 24+, copy both files and run

```sh
npm install agent-vcr@0.5.1 @openai/agents@0.25.0 ai@7.1.23 zod@4.6.7
node --test openai.test.mjs vercel.test.mjs
```

## Try the complete workflow

Run from this repository after building. The first command should exit 1. Its example order rule misses changed arguments.

```sh
base=examples/check-suite/traces/refund.run.json
bad=examples/check-suite/traces/unverified.run.json
node dist/cli.js mutate "$base" --test examples/regression/order.test.mjs
node dist/cli.js generate "$base" --out refund.test.mjs
AGENT_VCR_TRACE="$base" node --test refund.test.mjs
node dist/cli.js mutate "$base" --test refund.test.mjs
node dist/cli.js timeline "$base" "$bad" --out compare.html
AGENT_VCR_TRACE="$bad" node --test refund.test.mjs
```

The last command should fail because the trace skipped verification. Both outputs refuse to overwrite files. The HTML is standalone and contains arguments. Keep it private. Differences are positional so insertions can shift subsequent rows.

Generate once from a reviewed baseline. The test embeds one SHA-256 digest per position, name and argument object. Hashes of predictable values can be guessed. Sanitize before capture. Object key order is ignored. Analyses use v1 calls only. A fixed test against the same fixed file cannot detect changed code. Regenerate the **candidate** during CI by running your changed application with fake effects and deterministic inputs. Stop if capture fails. Keep the reviewed test unchanged until you approve a new baseline.

## Exercise your own checks

Use one trusted Node test file that reads the path in `process.env.AGENT_VCR_TRACE` and uses `node:assert` inside `node:test`. No shell command string, test discovery or dependency installation is needed. Tests are ordinary local programs with your process permissions and environment. Run only trusted, deterministic tests with external effects stubbed. An unrelated assertion failure can look like a catch.

Each invocation first runs the passing baseline. Each separate test process then gets one altered copy. VCR tries omitting and repeating calls, swapping distinct neighbors, omitting and changing individual top-level arguments, or introducing a call in an empty trace. The report numbers steps and arguments from one, in input order. A surviving mutation may represent intentionally permitted behavior. The default budget is 256 changes and 30 seconds per CLI invocation of a test file. Exit 0 means every change triggered an assertion, 1 means survivors, and 2 means the experiment could not be completed. Skips, TODOs, crashes, invalid input and a failing baseline invalidate the result.

Other runners can reuse their own boolean checks directly. A judge returns true for an acceptable trace, false for a rejected one. Exceptions abort the run.

```js
import { assertTrace, testMutations } from 'agent-vcr'
const report = await testMutations(trace, ({calls}) =>
  assertTrace(calls, { requires: [['refund_order', 'verify_order']] }).length === 0
)
console.log(report.survived)
```

## Diagnose a failing run

To find out whether one changed argument explains a failure, run a trusted, deterministic test with all external effects stubbed.

```sh
npx agent-vcr diagnose approved.json candidate.json --test refund.test.mjs
```

Without `--test`, the judge compares the ordered tool names and arguments exactly. For a policy that allows extra steps, pass your own judge. For example, this check requires a matching verification before a single refund.

```js
import { assertTrace, diagnoseArguments } from 'agent-vcr'

const sequence = [
  { name: 'verifyOrder', args: { orderId: 'A' } },
  { name: 'refund', args: { orderId: 'A', cents: 2500 } },
]
const report = await diagnoseArguments(approved, candidate, ({ calls }) =>
  calls.filter(c => c.name === 'refund').length === 1 &&
  assertTrace(calls, { sequence }).length === 0
)
console.log(report.status, report.trials.filter(t => t.passes))
```

The baseline must pass. If the candidate fails, each trial starts from the original candidate and restores one missing or changed top-level argument or removes one extra argument. Objects and arrays count as single arguments. For example, correcting only the verification ID can rescue a refund with the right amount. If the amount is wrong too, neither correction alone works.

Calls pair by tool name and occurrence. Tools with different call counts are skipped and listed in `unalignedTools` during diagnosis. Trials never add, remove or reorder calls. The report includes one-based candidate steps, tool names and argument names. It omits values.

- `passed` means the original candidate passed (exit 0).
- `isolated` means exactly one tested correction made the judge pass. `multiple` means several worked independently. `no-single-fix` means none worked, including when no trial was possible. All three keep exit 1 because the original candidate failed.
- Invalid traces, judge errors, a failing baseline or exceeding the 256-trial budget abort diagnosis (exit 2). The API accepts a fourth argument to change the budget.

These results describe what satisfies this judge. They cannot establish why the agent chose a value.

## Pull requests and local replay

Use the [GitHub Action](check.md) with `comment: true` and `pull-requests: write` on trusted PRs. The compact comment displays scenario and tool names and the first differing step. It omits argument values. Job summaries and downloadable reports can contain private values. Never grant write permissions to run untrusted PR code. Forks can use read-only summaries. Use the [VS Code viewer](../vscode) for interactive replay or the [Python SDK](../python) to compare traces in Python.
