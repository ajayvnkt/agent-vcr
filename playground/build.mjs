import { build } from 'esbuild'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const here = fileURLToPath(new URL('.', import.meta.url))
const read = (path) => readFile(new URL(path, import.meta.url), 'utf8')
const { outputFiles } = await build({
  absWorkingDir: here,
  entryPoints: ['app.js'],
  bundle: true,
  write: false,
  platform: 'browser',
  target: 'es2020',
  minify: true,
})
const [style, artwork] = await Promise.all([read('style.css'), read('tape.svg')])
const html = (await read('index.html'))
  .replace('/* style */', () => style)
  .replace('<!-- tape -->', () => artwork)
  .replace('/* app */', () => outputFiles[0].text)
await mkdir(new URL('./dist/', import.meta.url), { recursive: true })
await writeFile(new URL('./dist/index.html', import.meta.url), html)
console.log('Built playground/dist/index.html')

// The lab only parses traces in-browser. Leave Node hashing out of that bundle.
const lab = await build({
  absWorkingDir: here, entryPoints: ['browser.mjs'], bundle: true, write: false,
  platform: 'browser', target: 'es2022',
  plugins: [{name: 'offline', setup(b) {
    b.onResolve({filter: /^node:crypto$/}, () => ({path:'node:crypto', namespace:'unused'}))
    b.onLoad({filter: /.*/, namespace:'unused'}, () => ({
      contents: "export function createHash(){throw Error('No Node hashing in this browser build')}"
    }))
  }}],
})
const script = lab.outputFiles[0].text
if (/<\/script/i.test(script)) throw Error('Unexpected closing script tag')
const licenses = '\n<!--\n' + await read('../LICENSE') + '\n' + await read('../node_modules/zod/LICENSE') + '\n-->'
await writeFile(new URL('./dist/lab.html', import.meta.url),
  (await read('lab.html')).replace('/*SCRIPT*/', () => script) + licenses)
