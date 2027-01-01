# Agent VCR for VS Code

Inspect recorded tool calls offline in VS Code 1.90 or newer. No Node.js installation, account or API key is required.

## Install

[Install Agent VCR from Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=ajayvnkt.agent-vcr) or run the following command.

```sh
code --install-extension ajayvnkt.agent-vcr
```

For offline installation, download the VSIX from [GitHub Releases](https://github.com/ajayvnkt/agent-vcr/releases/tag/v0.5.0) and select **Extensions → … → Install from VSIX**.

## Replay a trace

Save this example as `approved.json` and open it in VS Code.

```json
{"version":1,"calls":[{"name":"verify","args":{"id":"A"}},{"name":"refund","args":{"id":"A"}}]}
```

Run **Agent VCR: Replay Trace** from the Command Palette. Step backward or forward and inspect each call's arguments. With no JSON editor active, choose a file when prompted.

## Compare two runs

Save a copy as `candidate.json`, changing only the refund ID to `B`.

Run **Agent VCR: Compare Two Traces** and pick the baseline followed by a candidate. Differences are positional. Insertions shift subsequent rows. File selection supports traces up to 5 MB. Treat inputs and the displayed arguments as private.

The viewer never invokes tools or evaluates project code.

To build, run `npm ci && npm run build:editor` at the repository root. Package the result in this directory with `vsce package --no-dependencies`.
