const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const test = require('node:test')

test('built extension replays both directions and compares without running scripts', async () => {
  const commands = {}, titles = [], errors = [], details = []
  const actions = ['Next','Inspect arguments','Previous','Done']
  const panel = {webview:{}}
  const calls = [{name:'read',args:{}},{name:'update',args:{id:2}}]
  const input = JSON.stringify({version:1,calls})
  const files = [input,JSON.stringify({version:1,calls:[]})]
  const vscode = {
    commands:{registerCommand:(key,fn)=>{commands[key]=fn}},
    ViewColumn:{Beside:2},
    workspace:{fs:{readFile:async()=>Buffer.from(files.shift())}},
    window:{
      activeTextEditor:{document:{languageId:'json',getText:()=>input}},
      showQuickPick:(items,{title})=>{titles.push(title);return actions.shift()},
      showInformationMessage:(name,opts)=>details.push(opts.detail),
      showErrorMessage:e=>errors.push(e),
      showOpenDialog:()=>['file'],
      createWebviewPanel:(name,title,col,opts)=>{
        assert.equal(opts.enableScripts,false)
        return panel
      },
    },
  }
  const mod = {exports:{}}
  const run = vm.runInThisContext('(function(module,require){'+fs.readFileSync(__dirname+'/extension.cjs','utf8')+'\n})')
  run(mod, id=>id==='vscode'?vscode:require(id))
  mod.exports.activate({subscriptions:[]})
  await commands['agent-vcr.replay']()
  assert.match(titles[0],/read/)
  assert.match(titles[1],/update/)
  assert.match(titles[3],/read/)
  assert.deepEqual(JSON.parse(details[0]),{id:2})
  await commands['agent-vcr.compare']()
  assert.match(panel.webview.html,/2 differences/)
  assert.equal(errors.length,0)
  vscode.window.activeTextEditor.document.getText=()=>'{'
  await commands['agent-vcr.replay']()
  assert.equal(errors.length,1)
})
