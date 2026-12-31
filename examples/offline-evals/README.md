# Offline checks for Google ADK and OpenAI Evals

A correct final answer can hide a changed sequence of tool calls. Missing
telemetry also limits which comparisons are fair. These examples use the
published Agent VCR 0.4.1 package and checked-in synthetic fixtures.

From this directory with Node 22.12+ (tested on 26.15.1), install once and
then run offline. No Python, model account or API key is needed for replay.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm test
npm run demo
```

The demo includes deliberate failures. The tests assert the expected outcome
of each case. Neither command rewrites the reviewed baseline.

## Google ADK — score each metric separately

For [ADK #9058](https://github.com/google/adk-python/issues/9058),
[capture_adk.py](capture_adk.py) calls ADK 2.17.1's `trace_tool_call` with
two toy functions in a local OpenTelemetry span context. It exports selected
v2 fields with fixed IDs and times, in reverse file order. These are
synthetic instrumentation calls, without an agent, live session or model.

[checks.mjs](checks.mjs) uses `traceFromOtelSpans` and `compareTraces`.
`NE` means not evaluated, with a reason. The denominators matter.

| Metric | Passed | Evaluated | Total | Missing evidence |
| --- | ---: | ---: | ---: | --- |
| Ordered names | 4 | 5 | 6 | tied starts |
| Ordered names and inputs | 2 | 4 | 6 | tied starts or no arguments |
| Both result attributes present | 4 | 4 | 6 | redaction or absent response |

The last metric checks capture availability only. A recorded negative response
still counts as present. With content disabled, names remain scorable. With
tied timestamps, reversing the export cannot change the order verdict.
The check assumes a known inventory of two serial tool spans in one trace.
It cannot reconstruct nested invocations, infer causality or prove completeness
of arbitrary exports. It does not implement ADK's `InferenceResult` adapter.

## OpenAI Evals — capture at execution, compare separately

For [Evals #1825](https://github.com/openai/evals/issues/1825),
[capture_evals.py](capture_evals.py) subclasses the
[pinned conversation runner](https://github.com/openai/evals/blob/8eac7a7de5215c907fbddc30efdaf316913eccdd/evals/elsuite/solver_tools_convo.py).
A scripted solver and local tools exercise the real parser, dispatch and final
answer logic. The capture records dispatched calls, normalized synthetic item,
zero-based turn, success/error status and terminal reason. Tool outputs and
solver text are omitted. The scalar correctness flag is for comparison only.

Nine of ten scripts return the correct answer. Six of those nine diverge
from [the baseline](baseline.json). Order, omission, changed input, grouping
two tools in one turn, a tool error and an answer that suppresses dispatch
each cause drift. The turn-limit case changes only the terminal reason.
Three inputs produce the same two dispatched calls, including two variations
in outer quotes that this runner strips.

The comparator gives a one-based first differing step and an independent
terminal flag. A changed surface label gives `INCOMPARABLE` even for matching
steps. The label is a manually maintained fixture version, not proof of
environment parity. This toy example expects exactly the inventory task's
input vocabulary and three-turn budget. No model performance is inferred.

To evaluate a single candidate in CI, call `compare(baseline, candidate)`
and require `result === 'MATCH'`. Invalid samples throw. To propose a new
baseline, separately review a known-good record from `openai.json`, omit
`is_correct`, and commit it as `baseline.json` in a reviewed change.

## Optional fixture regeneration

Use separate Python 3.12 environments. The commands below use uv and an
existing OpenAI Evals checkout at `8eac7a7de5215c907fbddc30efdaf316913eccdd`.
Run setup with network access. Captures themselves require no API calls.
Use disposable directories, synthetic inputs and a clean environment.

```sh
uv venv --python 3.12 .venv
uv pip install --python .venv/bin/python google-adk==2.17.1
.venv/bin/python capture_adk.py > /tmp/adk-replay.json
diff adk.json /tmp/adk-replay.json
```

In a separate environment with `EVALS_SRC` pointing at the checkout root,
install only the imports required for this code path.

```sh
uv venv --python 3.12 /tmp/fixture-evals-venv
uv pip install --python /tmp/fixture-evals-venv/bin/python \
  blobfile lz4 zstandard openai requests pyyaml tqdm tiktoken pandas \
  snowflake-connector-python backoff dacite tenacity
PYTHONPATH="$EVALS_SRC" /tmp/fixture-evals-venv/bin/python capture_evals.py > /tmp/runner-replay.json
diff openai.json /tmp/runner-replay.json
```

At import, this Evals revision constructs an unused client and imports an
unrelated type that triggers NLTK downloads. The script sets a dummy key
inside its own process and substitutes the type-only module with Evals'
`Message`. It runs with the original `Runner` methods. No client is invoked.
