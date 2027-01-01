import './compare.mjs';
import {assertTrace} from '../src/assert.ts';
import {parseRun} from '../src/regression.ts';
import {inspectRun,probes} from './core.mjs';
const el=id=>document.getElementById(id);
const examples=[['verify_order','refund_order','orderId'],['review_draft','send_email','draftId'],['check_stock','ship_order','orderId']];
const keys=['before','action','key'];
const rule=()=>Object.fromEntries(keys.map(k=>[k,el(k).value.trim()]));
const buttons=[...document.querySelectorAll('[data-i]')];
let trace, exported, generation=0;
function sample({before,action,key}) {
    return {version:1,calls:[before,action].map(name=>({name,args:{[key]:'sample-42'}}))};
}
function testFile(r){
    return [
        '// Check one happy path. Use a fresh, ordered execution trace from the code under test.',
        '// IDs and order alone do not establish authorization. Never include private data in fixtures.',
        "import {assertTrace,parseRun} from 'agent-vcr';",
        'const rule = '+JSON.stringify(r)+';',
        inspectRun.toString(),probes.toString(),
        'const path = process.argv[2];',
        "if (!path) throw Error('Supply a v1 trace JSON path or --demo for a synthetic example.');",
        "const trace = path === '--demo' ? "+JSON.stringify(sample(r))+" : parseRun(await (await import('node:fs/promises')).readFile(path,'utf8'));",
        'const baseline = inspectRun(trace,rule,assertTrace);',
        "if (!baseline.strict) throw Error('Trace failed. '+baseline.reason);",
        'const results = probes(trace,rule,assertTrace);',
        "console.log(path === '--demo' ? 'Synthetic example passed' : 'Input trace passed');",
        'console.table(results.map(x=>({mistake:x.title,caughtByOrder:!x.basic,caughtByCombined:!x.strict})));',
        "if (results.some(x=>x.strict)) throw Error('A simulated mistake escaped the test.');",''
    ].join('\n');
}
function reset(message){
    el('results').replaceChildren();
    el('basic').textContent=el('strict').textContent='—';
    el('download').disabled=true;
    exported='';
    el('status').className='status error';
    el('status').textContent=message;
}
function refresh(){
    reset('Load a valid trace or choose a sample.');
    if(!trace) return;
    try{
        const r=rule();
        const rows=probes(trace,r,assertTrace);
        for(const x of rows){
            const tr=el('results').insertRow();
            tr.insertCell().textContent=x.title;
            for(const k of ['basic','strict']){
                const td=tr.insertCell();
                td.className=x[k]?'no':'yes';
                td.textContent=x[k]?'Missed':'Caught';
            }
        }
        for(const k of ['basic','strict'])el(k).textContent=rows.filter(x=>!x[k]).length+' / '+rows.length;
        exported=testFile(r);
        el('download').disabled=false;
        el('status').className='status';
        el('status').textContent='✓ Baseline passes  ·  '+r.before+' → '+r.action;
    }catch(e){reset(e.message);}
}
function choose(i){
    generation++;
    buttons.forEach((b,j)=>b.setAttribute('aria-pressed',String(j===i)));
    el('file').value='';
    el('file').parentElement.classList.toggle('selected',i===-1);
    if(i===-1)return;
    keys.forEach((k,j)=>el(k).value=examples[i][j]);
    trace=sample(rule());
    refresh();
}
el('file').onchange=async e=>{
    const file=e.target.files[0];
    if(!file)return;
    choose(-1);
    const ticket=generation;
    trace=null;
    reset('Reading local file…');
    if(file.size>1000000)return reset('File exceeds 1 MB.');
    try{
        const data=parseRun(await file.text());
        if(ticket!==generation)return;
        trace=data;
        refresh();
    }catch{if(ticket===generation)reset('Use valid v1 JSON. Duplicate keys and imprecise numbers are rejected.');}
};
buttons.forEach((b,i)=>b.onclick=()=>choose(i));
keys.forEach(k=>el(k).oninput=refresh);
el('download').onclick=()=>{
    if(!exported)return;
    const url=URL.createObjectURL(new Blob([exported],{type:'text/javascript'}));
    const a=document.createElement('a');
    a.href=url;
    a.download='guard.mjs';
    a.click();
    setTimeout(()=>URL.revokeObjectURL(url),3000);
};
choose(0);
el('example').textContent=JSON.stringify(trace,null,2);
