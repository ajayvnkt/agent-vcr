import * as vscode from 'vscode'
import { parseRun } from '../src/regression.js'
import { timelineHtml } from '../src/timeline.js'

async function pick(title) {
  const [uri] = await vscode.window.showOpenDialog({ title, filters: { 'Trace': ['json'] }, canSelectMany: false }) ?? []
  if (!uri) return
  const file = await vscode.workspace.fs.readFile(uri)
  if (file.length > 5000000) throw Error('Trace exceeds 5 MB')
  return parseRun(new TextDecoder('utf-8', { fatal: true }).decode(file)).calls
}

async function replay() {
  const editor = vscode.window.activeTextEditor
  const calls = editor?.document.languageId === 'json'
    ? parseRun(editor.document.getText()).calls : await pick('Select a trace')
  if (!calls) return
  if (!calls.length) return vscode.window.showInformationMessage('Agent VCR · No calls recorded')
  let i = 0
  while (true) {
    const call = calls[i]
    const actions = []
    if (i + 1 < calls.length) actions.push('Next')
    if (i > 0) actions.push('Previous')
    actions.push('Inspect arguments', 'Done')
    const action = await vscode.window.showQuickPick(actions, {
      title: `Agent VCR · ${i + 1} / ${calls.length} · ${call.name}`,
      placeHolder: 'Recorded dispatch only. No tools run.',
    })
    if (!action || action === 'Done') return
    if (action === 'Inspect arguments') {
      await vscode.window.showInformationMessage(call.name, {
        modal: true, detail: JSON.stringify(call.args, null, 2),
      })
    } else i += action === 'Next' ? 1 : -1
  }
}

async function compare() {
  const baseline = await pick('Select the baseline trace')
  if (!baseline) return
  const candidate = await pick('Select the candidate trace')
  if (!candidate) return
  const panel = vscode.window.createWebviewPanel('agent-vcr.timeline', 'Agent VCR · Comparison',
    vscode.ViewColumn.Beside, { enableScripts: false, localResourceRoots: [] })
  panel.webview.html = timelineHtml(baseline, candidate)
}

export function activate(context) {
  for (const [name, command] of Object.entries({ replay, compare })) {
    context.subscriptions.push(vscode.commands.registerCommand('agent-vcr.' + name, async () => {
      try { await command() }
      catch { await vscode.window.showErrorMessage('Agent VCR needs a readable v1 trace with exact JSON inputs.') }
    }))
  }
}
