import {build} from 'esbuild'
import {readFile,writeFile} from 'node:fs/promises'
const license = await readFile('LICENSE','utf8') + '\n\nZod\n' + await readFile('node_modules/zod/LICENSE','utf8')
await writeFile('vscode/LICENSE',license)
await build({entryPoints:['vscode/main.js'], platform:'node', target:'node18',
  external:['vscode'], format:'cjs', outfile:'vscode/extension.cjs', bundle:true, minify:true})
