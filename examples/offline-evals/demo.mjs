import { readFileSync } from 'node:fs'
import { score, compare } from './checks.mjs'

const read = file => JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8'))
const google = Object.entries(read('adk.json')).map(([id, spans]) => ({id, ...score(spans)}))
console.table(google)
for (const metric of ['order', 'inputs', 'results']) {
  const pass = google.filter(r => r[metric] === 'PASS').length
  const evaluated = google.filter(r => !r[metric].startsWith('NE:')).length
  console.log(metric, {pass, evaluated, total: google.length})
}

const baseline = read('baseline.json')
const candidates = Object.entries(read('openai.json'))
console.table(candidates.map(([id, sample]) => ({id, correct: sample.is_correct, ...compare(baseline, sample)})))
