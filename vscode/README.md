# Agent VCR for VS Code

Install the VSIX from [GitHub Releases](https://github.com/ajayvnkt/agent-vcr/releases/tag/v0.5.0) with **Extensions → … → Install from VSIX**. Open a v1 trace JSON file and run **Agent VCR: Replay Trace**. Step backward or forward and inspect each call's arguments. With no JSON editor active, choose a file when prompted.

Run **Agent VCR: Compare Two Traces** and pick the baseline followed by a candidate. Differences are positional. Insertions shift subsequent rows. File selection supports traces up to 5 MB. Treat inputs and the displayed arguments as private.

This is an offline recorded-call viewer. It never invokes tools or evaluates project code. No Node installation, accounts or API keys are required.

To build, run `npm ci && npm run build:editor` at the repository root. Package the result in this directory with `vsce package --no-dependencies`.
