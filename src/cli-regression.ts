import { spawnSync } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { diagnoseArguments } from './diagnose.js'
import { generateTest, parseRun, testMutations, type TraceJudge } from './regression.js'
import { timelineHtml } from './timeline.js'

async function withTestJudge<T>(testFile: string, runAgainst: (judge: TraceJudge) => Promise<T>) {
  const dir = await mkdtemp(join(tmpdir(), 'agent-vcr-'))
  let run = 0
  try {
    return await runAgainst(async trace => {
      const path = join(dir, String(run++) + '.json')
      await writeFile(path, JSON.stringify(trace), {mode: 0o600, flag: 'wx'})
      try {
        const reporter = new URL('./mutation-reporter.js', import.meta.url).href
        const env = {...process.env, AGENT_VCR_TRACE: path}
        delete (env as NodeJS.ProcessEnv).NODE_TEST_CONTEXT
        const result = spawnSync(process.execPath, ['--test', '--test-reporter=' + reporter, resolve(testFile)], {
          env, encoding: 'utf8', timeout: 30000, killSignal: 'SIGKILL',
        })
        if (result.error || !result.stdout) throw Error('No test report. Check your test file and Node version.')
        const {passed, assertions, errors} = JSON.parse(result.stdout)
        if (errors === 0 && assertions === 0 && passed > 0 && result.status === 0) return true
        if (errors === 0 && assertions > 0 && result.status === 1) return false
        throw Error('Tests skipped, empty, crashed or failed without a Node assertion. Run the test directly.')
      } finally {
        await rm(path, {force: true})
      }
    })
  } finally {
    await rm(dir, {recursive: true, force: true})
  }
}

export async function regressionCommand(args: string[]): Promise<number> {
  const [cmd, file] = args
  if (cmd === 'mutate' && args.length === 4 && args[2] === '--test') {
    const source = parseRun(await readFile(file, 'utf8'))
    const report = await withTestJudge(args[3], judge => testMutations(source, judge))
    process.stdout.write(JSON.stringify(report, null, 2) + '\n')
    return report.survived.length ? 1 : 0
  }
  if (cmd === 'diagnose' && (args.length === 3 || (args.length === 5 && args[3] === '--test'))) {
    const baseline = parseRun(await readFile(file, 'utf8'))
    const candidate = parseRun(await readFile(args[2], 'utf8'))
    const report = args.length === 3 ? await diagnoseArguments(baseline, candidate) :
      await withTestJudge(args[4], judge => diagnoseArguments(baseline, candidate, judge))
    process.stdout.write(JSON.stringify(report, null, 2) + '\n')
    return report.status === 'passed' ? 0 : 1
  }
  if ((cmd === 'generate' && args.length === 4 || cmd === 'timeline' && args.length === 5)
      && args.at(-2) === '--out') {
    const trace = parseRun(await readFile(file, 'utf8'))
    const content = cmd === 'generate' ? generateTest(trace) :
      timelineHtml(trace.calls, parseRun(await readFile(args[2], 'utf8')).calls)
    await writeFile(args.at(-1)!, content, {flag: 'wx', mode: 0o600})
    return 0
  }
  throw Error('Invalid ' + cmd + ' arguments. See agent-vcr --help')
}
