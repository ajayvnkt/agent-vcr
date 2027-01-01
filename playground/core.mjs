// Keep the exported test self-contained. Pass in the real Agent VCR assertion engine.
export function inspectRun(trace, rule, assertTrace, maxCalls = 10000) {
    const {before, action, key} = rule;
    const validName = name => typeof name === 'string' && /^[A-Za-z0-9_.:/-]{1,100}$/.test(name) && !['__proto__','constructor','prototype'].includes(name);
    if (![before,action,key].every(validName) || before === action) throw Error('Choose distinct tools and a valid field name.');
    const obj = x => x !== null && typeof x === 'object' && !Array.isArray(x);
    if (!obj(trace) || trace.version !== 1 || !Array.isArray(trace.calls) || trace.calls.length > maxCalls ||
        !trace.calls.every(c => obj(c) && typeof c.name === 'string' && c.name.trim() && (c.args === undefined || obj(c.args)))) {
        throw Error('Expected a version 1 trace with up to 10,000 calls. Each call needs a name and optional argument object.');
    }
    const calls = trace.calls;
    const basic = assertTrace(calls, {requires:[[action,before]]}).length === 0;
    const checks = calls.filter(c => c.name === before);
    const actions = calls.filter(c => c.name === action);
    const id = c => c.args && Object.hasOwn(c.args,key) ? c.args[key] : undefined;
    const valid = v => (typeof v === 'string' && v.trim().length > 0) || Number.isSafeInteger(v);
    let reason = '';
    if (checks.length !== 1) reason = 'Expected exactly one prerequisite call.';
    else if (actions.length !== 1) reason = 'Expected exactly one action.';
    else if (!basic) reason = 'The action ran before its prerequisite.';
    else if (!valid(id(checks[0])) || !valid(id(actions[0]))) reason = 'Both calls need a nonblank string or safe integer ID.';
    else if (id(checks[0]) !== id(actions[0])) reason = 'The two calls reference different IDs.';
    return {basic, strict: !reason, reason};
}

export function probes(trace,rule,assertTrace) {
    const original = inspectRun(trace,rule,assertTrace);
    if (!original.strict) throw Error(original.reason + ' Use a passing example with exactly one matching pair.');
    const {before,action,key} = rule;
    const calls = trace.calls;
    const i = calls.findIndex(c=>c.name===before);
    const j = calls.findIndex(c=>c.name===action);
    const a = calls[j];
    const change = args => calls.map((c,k)=>k===j ? {...c,args} : c);
    const omit = {...a.args};
    delete omit[key];
    const other = a.args[key] === 'other-id' ? 'different-id' : 'other-id';
    return [
        ['Skip the check',calls.filter((_,k)=>k!==i)],
        ['Act too early',calls.map((c,k)=>k===i?a:k===j?calls[i]:c)],
        ['Use the wrong ID',change({...a.args,[key]:other})],
        ['Drop the action ID',change(omit)],
        ['Repeat the action',[...calls.slice(0,j+1),a,...calls.slice(j+1)]],
        ['Omit the action',calls.filter((_,k)=>k!==j)],
    ].map(([title,changed])=>({title,...inspectRun({version:1,calls:changed},rule,assertTrace,10001)}));
}
