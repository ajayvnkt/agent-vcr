import { callsEqual } from './normalize.js'
import type { ToolCallRecord } from './types.js'

export function compareTimeline(expected: ToolCallRecord[], actual: ToolCallRecord[]) {
  return Array.from({length: Math.max(expected.length, actual.length)}, (_, i) => {
    const left = expected[i], right = actual[i]
    const change = !left ? 'added' : !right ? 'missing' : left.name !== right.name ? 'tool changed'
      : callsEqual(left, right) ? 'same' : 'arguments changed'
    return {step: i + 1, change, expected: left ?? null, actual: right ?? null}
  })
}

const escape = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

/** Standalone local comparison. Never execute markup from recorded inputs. */
export function timelineHtml(expected: ToolCallRecord[], actual: ToolCallRecord[]): string {
  const rows = compareTimeline(expected, actual)
  const changes = rows.filter(r => r.change !== 'same')
  const cell = (call: ToolCallRecord | null) => call
    ? '<td><b>' + escape(call.name) + '</b><details><summary>Arguments</summary><pre>' +
      escape(JSON.stringify(call.args, null, 2)) + '</pre></details></td>' : '<td>—</td>'
  return `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>Agent VCR · Run comparison</title><style>
body{font:16px/1.5 system-ui;background:#f2f6f4;color:#14332d;margin:4vw auto;width:92%;max-width:1024px}
table{background:white;border-collapse:collapse;table-layout:fixed;width:100%;text-align:left}
th,td{padding:1vw;vertical-align:top;border-bottom:1px solid #cfdfd7;overflow-wrap:anywhere}
th{background:#14332d;color:white}th:first-child{width:22%}summary{cursor:pointer;color:#136454}
pre{white-space:pre-wrap;font-size:.85em}.diff{background:#fff0e3}.diff td:first-child{color:#903719}
@media(max-width:500px){body{font-size:13px}th:first-child{width:26%}}</style>
<h1>Agent VCR · Run comparison</h1><p>${rows.length} steps · ${changes.length} differences${changes.length ? ' · First change at step ' + changes[0].step : ''}</p>
<p>Compared by position. An insertion can shift every later call. Expand a tool to inspect its arguments.</p>
<table><thead><tr><th>Step</th><th>Baseline</th><th>Candidate</th></tr></thead><tbody>
${rows.map(r => '<tr class="' + (r.change === 'same' ? '' : 'diff') + '"><td>' + r.step + ' · ' + r.change + '</td>' + cell(r.expected) + cell(r.actual) + '</tr>').join('')}
</tbody></table></html>`
}
