import { resolve } from 'node:path'

// Node's runner sends structured test events. A process exit alone is never
// proof that an assertion caught a mutation.
type Failure = {code?: string; failureType?: string; cause?: Failure}
type Event = {type: string; data: {file?: string; name?: string; line?: number; column?: number; skip?: boolean; todo?: boolean; details?: {error?: Failure}}}

export default async function* reporter(events: AsyncIterable<Event>) {
  let passed = 0, assertions = 0, errors = 0
  for await (const {type, data} of events) {
    if (type !== 'test:pass' && type !== 'test:fail') continue
    // The runner synthesizes a 1:1 pass named after the file when it finds no tests.
    const fileOnly = data.file && data.name && data.line === 1 && data.column === 1 &&
      resolve(data.name) === resolve(data.file)
    if (fileOnly || data.skip || data.todo) { errors++; continue }
    if (type === 'test:pass') { passed++; continue }
    const e = data.details?.error
    if (e?.failureType === 'subtestsFailed') continue
    if (e?.failureType === 'testCodeFailure' && e.cause?.code === 'ERR_ASSERTION') assertions++
    else errors++
  }
  yield JSON.stringify({passed, assertions, errors})
}
