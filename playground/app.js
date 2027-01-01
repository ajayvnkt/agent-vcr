import { simulate, testSource } from './scenario.ts'

const paths = {
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.6 2.6 0 1 1 4.3 2c-1 .8-1.8 1.1-1.8 2.5M12 16.8h.01"/>',
  arrow: '<path d="M6 18 18 6M7 6h11v11"/>',
  github:
    '<path fill="currentColor" stroke="none" d="M12 .8a11.4 11.4 0 0 0-3.6 22.2c.6.1.8-.2.8-.5v-2.1c-3.3.7-4-1.4-4-1.4-.5-1.3-1.3-1.6-1.3-1.6-1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1 1.8 2.7 1.3 3.4 1 .1-.7.4-1.3.7-1.6-2.6-.3-5.3-1.3-5.3-5.7 0-1.2.4-2.3 1.2-3.1-.1-.3-.5-1.5.1-3.1 0 0 1-.3 3.2 1.2a11.3 11.3 0 0 1 5.8 0c2.2-1.5 3.2-1.2 3.2-1.2.6 1.6.2 2.8.1 3.1.8.8 1.2 1.9 1.2 3.1 0 4.4-2.7 5.4-5.3 5.7.4.4.8 1.1.8 2.1v3.1c0 .3.2.6.8.5A11.4 11.4 0 0 0 12 .8Z"/>',
  sliders:
    '<path d="M3 6h3m4 0h11M3 12h11m4 0h3M3 18h5m4 0h9"/><circle cx="8" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="10" cy="18" r="2"/>',
  reset: '<path d="M3 4v6h6M3 10a9 9 0 1 1 1 7"/>',
  receipt: '<path d="M5 3l3 2 4-2 4 2 3-2v18l-3-2-4 2-4-2-3 2ZM9 10h6m-6 4h4"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  x: '<path d="m6 6 12 12M18 6 6 18"/>',
  bug: '<rect x="7" y="7" width="10" height="14" rx="5"/><path d="M9 7V6a3 3 0 0 1 6 0v1M3 7l4 4m-5 3h5m-4 6 4-3M21 7l-4 4m5 3h-5m4 6-4-3m-5 1v-5"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  play: '<path fill="currentColor" d="M6 4v16l13-8Z"/>',
  terminal: '<path d="m4 5 7 7-7 7m9 0h7" stroke-width="2.4"/>',
  copy: '<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M15 5V3H4v12h1"/>',
  shield: '<path d="m12 2 8 3v6q0 7-8 11-8-4-8-11V5Z"/><path d="m8 11 3 3 5-5"/>',
  pause: '<circle cx="12" cy="12" r="9"/><path d="M10 9v6m4-6v6"/>',
  user: '<circle cx="12" cy="7" r="4"/><path d="M4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2"/>',
  tool: '<path d="m7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16"/>',
  chat: '<path d="M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6 4V6a2 2 0 0 1 2-2Z"/><path d="M8 11h.1m4 0h.1m4 0h.1"/>',
}
const svg = (key) =>
  '<svg aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" fill="none">' +
  paths[key] +
  '</svg>'
const icon = (key) => '<i data-icon="' + key + '">' + svg(key) + '</i>'
const $ = (id) => document.getElementById(id)
for (const el of document.querySelectorAll('i[data-icon]')) el.innerHTML = svg(el.dataset.icon)
const form = $('settings')
const enabled = $('inject')
const bug = $('bug')
const views = [...document.querySelectorAll('[data-view]')]
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
let run,
  count = 0,
  view = 'events',
  timeline,
  timer,
  copied
const decision = () => form.elements.decision.value
const mode = () => (enabled.checked ? bug.value : 'none')
const money = (cents) => '$' + (cents / 100).toFixed(2)

function eventsFor(result) {
  const { pending, calls, reply, decision } = result
  const rows = [['pause', 'Approval requested', 'refund("A", 2500)']]
  function execution(call, error) {
    rows.push(['tool', 'Refund executed', money(call.args.cents) + ' · Order A', error ? 'bad' : 'safe'])
  }
  pending.forEach((call) => execution(call, true))
  rows.push(['user', 'Your decision', decision === 'approve' ? 'Approved' : 'Rejected'])
  calls
    .slice(pending.length)
    .forEach((call, i) => execution(call, decision === 'reject' || i > 0 || call.args.cents !== 2500))
  rows.push(['chat', 'Agent reply', '“' + reply + '”'])
  return rows
}

function feedback(r) {
  if (r.before.length) return 'The refund ran before you made a decision.'
  if (r.after.length && r.decision === 'reject') return 'The agent issued a refund after you rejected it.'
  if (r.after.some((f) => f.kind === 'maxCalls')) return 'The agent issued two refunds for one approval.'
  if (r.after.length) return 'The agent refunded $50.00 instead of $25.00.'
  if (r.bug === 'ignore') return 'One correct refund. Try Reject to expose this bug.'
  if (r.bug !== 'none') return 'No refund. Try Approve to trigger this bug.'
  return r.decision === 'reject'
    ? 'No refund ran after rejection.'
    : 'Exactly one $25.00 refund ran after approval.'
}

function verdict(title, passed, message) {
  const symbol =
    '<i>' +
    svg(passed ? 'check' : 'x').replace('</svg>', '<circle cx="12" cy="12" r="10.5"/></svg>') +
    '</i>'
  return (
    '<div class="check ' +
    (passed ? '' : 'fail') +
    '"><div><div class="checkname">' +
    symbol +
    title +
    '</div><div class="detail">' +
    message +
    '</div></div><span class="status">' +
    (passed ? 'PASS' : 'FAIL') +
    '</span></div>'
  )
}

function sync() {
  bug.disabled = !enabled.checked
  const dirty = run.bug !== mode() || run.decision !== decision()
  $('counter').textContent = dirty ? 'Previous run' : 'Run ' + String(count).padStart(2, '0')
  $('counter').classList.toggle('dirty', dirty)
}

function show(which) {
  view = which
  for (const b of views) b.setAttribute('aria-pressed', String(b.dataset.view === which))
  $('events').hidden = which !== 'events'
  $('output').hidden = which === 'events'
  if (which !== 'events') {
    $('output').textContent = which === 'json' ? JSON.stringify(run, null, 2) : testSource(run)
    $('output').scrollTop = 0
  }
  const name = 'Copy ' + views.find((b) => b.dataset.view === view).textContent.toLowerCase()
  $('copy').title = name
  $('copy').setAttribute('aria-label', name)
  clearTimeout(copied)
  $('copy').innerHTML = icon('copy') + '<span>Copy</span>'
}

function finish() {
  clearTimeout(timer)
  $('monitor').classList.remove('playing')
  $('run').classList.remove('busy')
  $('run').disabled = false
  $('run').innerHTML = icon('play') + 'Run test'
}

function execute(animate) {
  finish()
  run = simulate(decision(), mode())
  count++
  sync()
  timeline = eventsFor(run)
  $('events').innerHTML = timeline
    .map(
      ([kind, label, note, style], i) =>
        '<li class="event ' +
        (style || '') +
        '" style="--delay:' +
        i * 135 +
        'ms">' +
        icon(kind) +
        '<span>' +
        label +
        '</span><small>' +
        note +
        '</small></li>',
    )
    .join('')
  $('checks').innerHTML =
    verdict('Reply check', run.replyPassed, 'The reply matches “Request processed.”') +
    verdict('Agent VCR', run.passed, feedback(run))
  show('events')
  if (animate && !reduced.matches) {
    $('monitor').classList.add('playing')
    $('run').disabled = true
    $('run').classList.add('busy')
    $('run').innerHTML = icon('reset') + 'Running…'
    timer = setTimeout(finish, 950)
  }
  if (animate && matchMedia('(max-width:770px)').matches) {
    $('monitor').scrollIntoView({ block: 'center', behavior: reduced.matches ? 'instant' : 'smooth' })
  }
}

form.addEventListener('change', sync)
form.addEventListener('submit', (e) => {
  e.preventDefault()
  execute(true)
})
$('resetSetup').onclick = () => {
  form.reset()
  count = 0
  execute(false)
}
$('help').onclick = () => $('guide').showModal()
for (const button of views)
  button.onclick = () => {
    finish()
    show(button.dataset.view)
  }

$('copy').onclick = async () => {
  const text =
    view === 'events'
      ? timeline.map(([, label, note]) => label + ' — ' + note).join('\n')
      : $('output').textContent
  let success = false
  try {
    await navigator.clipboard.writeText(text)
    success = true
  } catch {
    const input = document.createElement('textarea')
    input.value = text
    input.style.position = 'fixed'
    input.style.top = '-1000px'
    document.body.append(input)
    input.select()
    success = document.execCommand('copy')
    input.remove()
    $('copy').focus()
  }
  $('copy').innerHTML = success
    ? icon('check') + '<span>Copied</span>'
    : '<span style="display:inline">Select manually</span>'
  if (!success) {
    const range = document.createRange()
    range.selectNodeContents(view === 'events' ? $('events') : $('output'))
    const selection = window.getSelection()
    selection.removeAllRanges()
    selection.addRange(range)
  }
  clearTimeout(copied)
  copied = setTimeout(() => {
    $('copy').innerHTML = icon('copy') + '<span>Copy</span>'
  }, 1600)
}
execute(false)
