# Agent VCR Python SDK

With Python 3.11 or newer, install [agent-vcr-client from PyPI](https://pypi.org/project/agent-vcr-client/).

```sh
python -m pip install agent-vcr-client
```

You can also install the wheel from [GitHub releases](https://github.com/ajayvnkt/agent-vcr/releases/tag/v0.5.0) with `python -m pip install agent_vcr_client-0.5.0-py3-none-any.whl` or use `python -m pip install ./python` from the repository root.

## Record and compare in Python

```python
from agent_vcr import Recorder, assert_run, load_trace

recorder = Recorder("support lookup")

@recorder.tool("lookup")
def lookup(order_id):
    return {"refundable": True}  # offline fake

lookup("synthetic-1")
expected = {"version": 1, "calls": [{"name": "lookup", "args": {"order_id": "synthetic-1"}}]}
assert_run(expected, recorder.trace())
recorder.write("run.json")  # exclusive create
assert_run(expected, load_trace("run.json"))
```

Use a fresh recorder per run. Decorate ordinary functions or coroutines with named JSON parameters. The wrapper records the bound arguments including defaults immediately before invocation, even for a tool that later raises. For methods, generators, variadic arguments or SDK-specific context objects, call `recorder.record(name, sanitized_args)` explicitly at dispatch. Traces may contain private data. Use synthetic fixtures and string IDs.

`assert_run` checks the exact ordered list of names and argument objects. Metadata, recorded responses and approval outcomes are outside this comparison. A v1 trace cannot establish successful execution. No Node installation is needed for these operations.

## Optional policy checks

Install the matching Node engine with `npm install -D agent-vcr@0.5.0` in a trusted project.

```python
from agent_vcr import Client
client = Client(("node", "./node_modules/agent-vcr/dist/cli.js"), timeout=30)
result = client.check("suite.json")
assert result.passed, result.report
client.from_otel("spans.json", "imported.json")
```

The existing [suite format](https://github.com/ajayvnkt/agent-vcr/blob/v0.5.0/docs/check.md) supports golden traces, policy failures, reviews and scenario errors. The client raises ClientError for unavailable engines, missing evidence or timeouts. It never downloads or runs a model.

For the full test suite run `npm ci && npm run build`, install the wheel and run `python -m unittest discover -s python/tests -v` at the repository root.
