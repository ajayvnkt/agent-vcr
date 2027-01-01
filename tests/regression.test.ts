import {describe, it, expect} from 'vitest'
import {mkdtempSync, readFileSync, writeFileSync, rmSync} from 'node:fs'
import {join} from 'node:path'
import {spawnSync} from 'node:child_process'
import {captureTools, compareTimeline, formatPullRequest, generateTest, parseRun, regressionSnapshot,
  runCheck, testMutations, timelineHtml, type TraceFileV1} from '../src/index.js'

const trace: TraceFileV1 = {version:1, calls:[
  {name:'verify', args:{id:'a'}}, {name:'pay', args:{id:'a'}},
]}
describe('release regressions', () => {
  it('catches every changed call and treats reordered object keys as equal', async () => {
    const snapshot = (x: TraceFileV1) => regressionSnapshot(x).join()
    const baseline = snapshot(trace)
    const result = await testMutations(trace, t => snapshot(t) === baseline)
    expect(result.total).toBe(9)
    expect(result.survived).toEqual([])
    const single = (args: object) => snapshot({version:1,calls:[{name:'x',args:{...args}}]})
    expect(single({a:1,b:2})).toEqual(single({b:2,a:1}))
    expect(single({a:1})).not.toEqual(single({a:'1'}))
    expect(generateTest(trace)).not.toContain('verify')
  })
  it('preserves inputs, detects survivors and refuses broken judges', async () => {
    const result = await testMutations(trace, async t => { t.calls.length = 0; return true })
    expect(result.survived).toHaveLength(9)
    expect(trace.calls).toHaveLength(2)
    await expect(testMutations(trace, () => false)).rejects.toThrow('Baseline')
    await expect(testMutations(trace, t => t.calls.length === 2 ? true : undefined as any)).rejects.toThrow('boolean')
    await expect(testMutations(trace, () => true, 1)).rejects.toThrow('budget')
    expect((await testMutations({version:1,calls:[]}, t => t.calls.length === 0)).caught).toHaveLength(1)
    const c = {name:'x',args:{n:0,o:{},a:[],b:false,z:null}}
    expect((await testMutations({version:1,calls:[c,c]}, () => true)).total).toBe(24)
  })
  it.each(['{"a":1,"a":2}','{"v":1.00000000000000001}','{"__proto__":1}', 'null'])('refuses invalid arguments %s', args => {
    expect(() => parseRun('{"version":1,"calls":[{"name":"f","args":'+args+'}]}')).toThrow()
  })
  it('records sync and async dispatches, preserves return values and snapshots', async () => {
    const c = captureTools()
    const tools = c.vercel({read:{execute: async (input: {id:number}, ctx: string) => ctx + input.id}})
    const input = {id: 3}
    expect(await tools.read.execute(input, 'order')).toBe('order3')
    input.id++
    const s = c.trace()
    expect(s.calls[0].args.id).toBe(3)
    s.calls.pop()
    const call = c.openai({name:'write', execute(){ throw Error('refused') }})
    expect(() => call.execute()).toThrow('refused')
    expect(c.trace().calls.map(c => c.name)).toEqual(['read','write'])
    expect(() => c.vercel({bad:{}})).toThrow('execute')
  })
  it('reports positional differences and escapes HTML', () => {
    const other = [{name:'verify',args:{id:'</pre><script>'}},{name:'</td>',args:{}},trace.calls[0]]
    expect(compareTimeline(trace.calls, other).map(r=>r.change)).toEqual(['arguments changed','tool changed','added'])
    expect(compareTimeline(other,trace.calls)[2].change).toBe('missing')
    const html = timelineHtml(trace.calls,other)
    expect(html).not.toContain('<script>')
    expect(html).toContain('First change at step 1')
  })
  it('reports the first changed step privately in an updatable PR comment', async () => {
    const r = await runCheck('examples/check-suite/suite.failing.json')
    const md = formatPullRequest(r)
    expect(md.startsWith('<!-- agent-vcr:check -->')).toBe(true)
    expect(md).toContain('first difference at step 2')
    expect(md).not.toContain('4471')
    expect(md).not.toContain('orderId')
  })
})

it('generates a runnable node test, diagnoses survivors, and refuses crashes and skips', () => {
  const temp = mkdtempSync(join(process.cwd(), 'regression-'))
  const cli = (args:string[])=>spawnSync(process.execPath,['dist/cli.js',...args],{encoding:'utf8'})
  try {
    const file = join(temp,'base file.json'), test = join(temp,'test.mjs'), html = join(temp,'timeline.html')
    writeFileSync(file,JSON.stringify({version:1,calls:[{name:'read',args:{}}]}))
    const generate = ['generate',file,'--out',test]
    expect(cli(generate).status).toBe(0)
    expect(cli(generate).status).toBe(2)
    const check = ['mutate',file,'--test',test]
    const run = cli(check)
    expect(run.status,run.stderr).toBe(0)
    expect(JSON.parse(run.stdout).caught).toHaveLength(2)
    expect(cli(['timeline',file,file,'--out',html]).status).toBe(0)
    expect(readFileSync(html,'utf8')).toContain('0 differences')
    const write = (s:string) => writeFileSync(test,"import test from 'node:test'\n"+s)
    write("test('weak', () => {})")
    expect(cli(check).status).toBe(1)
    for(const s of ["test.skip('skipped',()=>{})", "test('oops',()=>{throw Error()})",
      "import {readFileSync} from 'node:fs'; test('conditional',()=>{if(!JSON.parse(readFileSync(process.env.AGENT_VCR_TRACE)).calls.length)throw Error('broken')})"]) {
      write(s)
      expect(cli(check).status).toBe(2)
    }
  } finally { rmSync(temp,{recursive:true,force:true}) }
},30000)
