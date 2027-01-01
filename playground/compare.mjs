import {timelineHtml} from '../src/timeline.ts'
import {parseRun} from '../src/regression.ts'
const get=id=>document.getElementById(id)
let revision=0
async function compare(){
  const ticket=++revision
  const files=['baseline','candidate'].map(id=>get(id).files[0])
  get('frame').hidden=true
  get('frame').srcdoc=''
  get('compareStatus').textContent='Choose both files to compare their steps.'
  if(!files.every(Boolean))return
  try {
    if(files.some(f=>f.size>1000000))throw Error()
    const [a,b]=await Promise.all(files.map(async f=>parseRun(await f.text())))
    if(ticket!==revision)return
    get('frame').srcdoc=timelineHtml(a.calls,b.calls)
    get('frame').hidden=false
    get('compareStatus').textContent='Comparison ready · arguments stay in this tab.'
  }catch{
    if(ticket===revision)get('compareStatus').textContent='Use two valid v1 trace files, up to 1 MB each.'
  }
}
for (const id of ['baseline','candidate'])get(id).addEventListener('change',compare)
