import {inspect, rules} from './validate.mjs'

const $ = id => document.getElementById(id)
const all = selector => [...document.querySelectorAll(selector)]
const esc = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const json = value => JSON.stringify(value, null, 2)
const load = async name => {
  const response = await fetch('/data/' + name + '.json')
  if (!response.ok) throw Error('Could not load ' + name)
  return response.json()
}

const labels = {required:'Missing field', choice:'Conflicting choices', binding:'Invalid code', shape:'Wrong JSON type'}
const captions = {required:'Required fields', choice:'Choose at most one', binding:'Closed code lists', shape:'JSON types'}
const titles = {
  planted:['50 errors planted.', '50 caught.',
    'Claude read HL7 FHIR definitions and returned a test plan. Java rejected any check the spec does not back, then ran it on 70 synthetic records. The clean copy raised no false alarms.'],
  clean:['70 clean records.', 'No false alarms.',
    'Same plan, same record IDs. This server has the original records, before I changed 50 of them. Pick a record to inspect it.'],
  public:['11 HAPI responses.', 'No issues found.',
    'The public R4 test server sent its capability list and ten zero counts for an ID that does not exist. That checks the response envelopes, not the server data. It requested no patient records.']
}
let plan, fields, summary
let target = 'planted', view = 'evidence', row = 1, column = 0
let timer = null, through = Infinity
const reports = {}
const run = () => reports[target]
const active = () => run().exchanges[row]
const isPublic = () => target === 'public'
const probeFor = type => plan.probes.find(p => p.resource === type)
const cellEntries = x => x.data.entry?.map(e => e.resource) ?? [x.data]
const matches = (x, record) => x.findings.filter(f => f.id === (record.id ?? '') && f.resource === record.resourceType)
const selected = () => cellEntries(active())[column]
function firstIssue(index) {
  const x = run().exchanges[index]
  return Math.max(0, cellEntries(x).findIndex(item => matches(x, item).length))
}
const nameFor = x => x.request.slice(5).split('?')[0]
const typeFor = x => nameFor(x) === 'metadata' ? 'CapabilityStatement' : nameFor(x)
const clause = (type, field) => `https://hl7.org/fhir/R4/${type.toLowerCase()}-definitions.html#${type}.${field.replace('[x]', '_x_')}`

async function recording(name) {
  const result = await load(name)
  if (result.planSha256 !== summary.planSha256) throw Error('The plan has changed. Refresh the page.')
  result.exchanges.forEach(x => { x.data = JSON.parse(x.body) })
  reports[name] = result
}

function buttonFor(x, i, entry, j) {
  const pending = i > through
  const issue = matches(x, entry)[0]
  const text = pending ? 'Waiting' : issue ? labels[issue.rule] + ' ' + issue.field : 'No finding'
  const label = esc(typeFor(x) + ' ' + (entry.id ?? 'response') + ' · ' + text)
  const kind = pending ? 'pending' : issue ? 'bad' : 'good'
  return `<button class="cell ${kind}" title="${label}" aria-label="${label}" data-row="${i}" data-col="${j}"
    aria-pressed="${row === i && column === j}">${pending ? '·' : issue ? '×' : '✓'}</button>`
}

function matrix() {
  const xs = run().exchanges
  const visible = xs.slice(0, through + 1)
  const count = visible.reduce((n, x) => n + x.checks, 0)
  const found = visible.reduce((n, x) => n + x.findings.length, 0)
  $('progress').textContent = `${visible.length}/${xs.length} requests · ${count} checks · ${found} flagged`
  $('colsTitle').textContent = isPublic() ? 'Count response' : 'Records in response'
  const cells = (x, i) => cellEntries(x).map((item, j) => buttonFor(x, i, item, j)).join('')
  $('rows').innerHTML = xs.map((x, i) => `<div class="row ${i === row ? 'selected' : ''}">
    <button class="rowName" data-row="${i}" aria-pressed="${i === row}">${esc(nameFor(x))}</button>
    <div class="cells">${!i || isPublic() ? '<span class="http">' + (i > through ? '…' : 'HTTP ' + x.status) + '</span>' : ''}
    ${cells(x, i)}</div></div>`).join('')
  $('picker').innerHTML = xs.map((x, i) =>
    `<option value="${i}" ${row === i ? 'selected' : ''}>${esc(nameFor(x))}</option>`).join('')
  $('smallCells').innerHTML = (!row || isPublic() ?
    '<span class="http">HTTP ' + xs[row].status + ' · ' + xs[row].checks + ' checks</span>' : '') + cells(xs[row], row)
  $('legend').innerHTML = isPublic() ? 'Only response envelopes were checked.' :
    '<span><b class="bad">×</b> Flagged</span><span><b class="good">✓</b> No finding</span><span>Pick a record</span>'
}

function renderCode(record, issue) {
  const lines = [['{', '']]
  const entries = Object.entries(record)
  entries.forEach(([key, v], i) => {
    const bad = issue?.properties.includes(key)
    const value = JSON.stringify(v).replaceAll('":', '": ')
    lines.push([`  <span class="key">${esc(JSON.stringify(key))}</span>: <span class="value">${esc(value)}</span>${i < entries.length - 1 ? ',' : ''}`, bad ? 'changed' : ''])
  })
  if (issue?.rule === 'required') lines.push([`  // missing &quot;${esc(issue.field)}&quot;`, 'changed'])
  lines.push(['}', ''])
  return lines.map(([text, style], i) =>
    `<span class="line ${style}"><span class="ln">${String(i + 1).padStart(2, '0')}</span><span>${text}</span></span>`).join('')
}

function request(x) {
  const [verb, path] = x.request.split(' ')
  return `<div class="request"><b>${verb}</b> <span>${esc(path)}</span><em>${x.status} OK</em></div>`
}

function evidence(x, record, issue) {
  const type = record.resourceType
  const isEnvelope = !row || isPublic()
  const title = issue ? labels[issue.rule] : 'No finding'
  const field = issue ? '.' + issue.field : ''
  const explain = issue ? issue.field === 'subject' && type === 'MedicationRequest'
    ? "The prescription has no subject. The recipient can't tell who the order is for."
    : issue.expected : !row ? 'The server advertised support for the planned searches.'
    : isPublic() ? 'The server returned a count for the synthetic ID. The reply contained no records.'
    : 'This record passed the checks that applied to it. You can change the JSON in Edit record.'
  const detail = isEnvelope ? json(record).slice(0, 1800) : null
  return `<div class="diagnosis">
    <div class="outcome ${issue ? 'fail' : 'pass'}">${issue ? '×' : '✓'} ${title}</div>
    <h2>${esc(type + field)}</h2>
    <p>${esc(explain)}</p>
    ${issue ? `<a href="${esc(issue.clause)}" target="_blank" rel="noopener">HL7 R4 · ${esc(issue.definition.split(' bind=')[0])} ↗</a>` :
    `<a href="https://hl7.org/fhir/R4/${type.toLowerCase()}.html" target="_blank" rel="noopener">Read the HL7 definition ↗</a>`}
    </div>
    <div class="terminal">
      ${request(x)}
      <div class="codebar"><span>${isEnvelope ? 'Response' : 'Response · entry ' + (column + 1) + ' of ' + x.data.entry.length} ${!row ? '· excerpt' : ''}</span>
      ${!isEnvelope ? `<button id="compare">${target === 'planted' ? 'Show clean copy' : 'Show test copy'} ⇄</button>` : ''}</div>
      <pre class="code" tabindex="0">${isEnvelope ? esc(detail) : renderCode(record, issue)}</pre>
      <details id="wire"><summary>Request and raw response body</summary><pre tabindex="0"></pre></details>
    </div>`
}

function showWire() {
  const d = $('wire')
  if (!d.open || d.querySelector('pre').textContent) return
  const x = active()
  d.querySelector('pre').textContent = `GET ${run().base}${x.request.slice(4)}
Accept: ${run().accept}
User-Agent: FHIR-Proof/1.0 (read-only R4 demo)

HTTP ${x.status}
Content-Type: ${x.contentType}

${x.body}`
}

function planView(x) {
  const probe = probeFor(isPublic() && row ? 'Bundle' : typeFor(x))
  return `<div class="plan">
    <div class="overline">Claude Sonnet 5.5 · Recorded plan</div>
    <h2>${esc(probe.resource)}</h2>
    <p>${esc(probe.reason)}</p>
    <div class="request"><b>GET</b><span>${esc(x.request.slice(4))}</span></div>
    <dl>${rules.filter(r => probe[r].length).map(rule =>
      `<dt>${captions[rule]} · ${probe[rule].length}</dt><dd>${probe[rule].map(f =>
        `<a target="_blank" rel="noopener" href="${clause(probe.resource, f)}">${esc(f)}</a>`).join(' ')}</dd>`).join('')}</dl>
    <p class="planLinks"><a href="/data/prompt.txt">Model input ↗</a><a href="/data/plan.json">All ${summary.assertions} checks ↗</a></p></div>`
}

function editorView(record) {
  return `<div class="lab">
    <h2>Try a change</h2>
    <p>Use synthetic data only. These checks run in your browser. Your edits stay on this page and leave the score alone.</p>
    <textarea id="input" aria-label="Synthetic resource JSON" spellcheck="false" autocorrect="off" autocapitalize="off">${esc(json(record))}</textarea>
    <div class="actions"><button id="validate" class="primary">Check JSON</button>
    <button id="repair">Load clean copy</button><button id="reset">Reset</button></div>
    <div id="verdict" role="status"></div></div>`
}

function validate() {
  const type = typeFor(active())
  try {
    const {checks, findings} = inspect(JSON.parse($('input').value), probeFor(type), fields[type])
    $('verdict').innerHTML = `<b class="${findings.length ? 'fail' : 'pass'}">${checks} checks · ${findings.length} flagged</b>` +
      findings.map(f => `<p><a target="_blank" rel="noopener" href="${clause(type, f.field)}">${esc(f.field)} ↗</a> ${esc(f.expected)}</p>`).join('')
  } catch (error) {
    $('verdict').textContent = error instanceof SyntaxError ? 'Invalid JSON. ' + error.message : error.message
  }
}

function detail() {
  const x = active(), record = selected()
  const issue = matches(x, record)[0]
  const canEdit = !isPublic() && !!row
  if (view === 'editor' && !canEdit) view = 'evidence'
  for (const b of all('[data-view]')) {
    b.setAttribute('aria-pressed', b.dataset.view === view)
    if (b.dataset.view === 'editor') b.hidden = !canEdit
  }
  $('detail').innerHTML = view === 'editor' ? editorView(record)
    : view === 'plan' ? planView(x) : evidence(x, record, issue)
  if (view === 'editor') {
    $('validate').onclick = validate
    $('input').oninput = () => { $('verdict').textContent = 'Edited. Check JSON to see the result.' }
    $('input').onkeydown = e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) validate() }
    $('repair').onclick = () => {
      $('input').value = json(cellEntries(reports.clean.exchanges[row])[column])
      validate()
    }
    $('reset').onclick = () => { $('input').value = json(record); validate() }
    validate()
  }
  if ($('wire')) $('wire').ontoggle = showWire
  if ($('compare')) $('compare').onclick = () => switchTarget(target === 'clean' ? 'planted' : 'clean', true)
}

function render() {
  matrix()
  detail()
  $('play').innerHTML = timer ? '<i class="pause"></i>Stop replay' : '<i class="play"></i>Replay run'
  $('stamp').textContent = timer ? 'Playing recording' :
    'Recorded ' + new Date(run().recorded).toLocaleDateString('en-CA', {timeZone:'America/Toronto', day:'numeric',month:'short',year:'numeric'})
}

function stop() {
  clearTimeout(timer)
  timer = null
  through = Infinity
}

function replay() {
  if (timer) { stop(); render(); return }
  row = 1
  column = firstIssue(row)
  through = 0
  view = 'plan'
  const advance = () => {
    if (view === 'plan') { row = 1; view = 'evidence' }
    else if (row < run().exchanges.length - 1) row++
    else { stop(); row = 1 }
    through = timer ? row : Infinity
    column = firstIssue(row)
    if (timer) timer = setTimeout(advance, 1650)
    render()
  }
  timer = setTimeout(advance, 3300)
  render()
}

function select(i, j = firstIssue(i)) {
  stop()
  row = i
  column = j
  render()
}

function step(direction) {
  const num = run().exchanges.length
  if (view === 'plan') return select((row + direction + num) % num)
  let i = row, j = column + direction
  if (j < 0) {
    i = (row - 1 + num) % num
    j = cellEntries(run().exchanges[i]).length - 1
  } else if (j >= cellEntries(active()).length) {
    i = (row + 1) % num
    j = 0
  }
  select(i, j)
}

async function switchTarget(name, keep = false) {
  stop()
  if (!reports[name]) {
    $('progress').textContent = 'Opening the HAPI recording…'
    const controls = all('#workbench button, #picker, #play')
    controls.forEach(b => b.disabled = true)
    try { await recording(name) }
    catch { $('progress').textContent = 'Could not load recording. Try again.'; return }
    finally { controls.forEach(b => b.disabled = false) }
  }
  const sameRecords = !isPublic() && name !== 'public'
  target = name
  if (!keep) {
    if (!sameRecords) { row = 1; column = firstIssue(row) }
    view = 'evidence'
  }
  const [headline, score, explanation] = titles[name]
  $('headline').innerHTML = `${headline} <span>${score}</span>`
  $('description').textContent = explanation
  $('download').href = '/data/' + name + '.json'
  for (const b of all('[data-target]')) b.setAttribute('aria-pressed', b.dataset.target === name)
  render()
}

async function start() {
  ;[plan, fields, summary] = await Promise.all(['plan','fields','summary'].map(load))
  await Promise.all(['planted','clean'].map(recording))
  column = firstIssue(row)
  $('play').disabled = false
  $('play').onclick = replay
  $('picker').onchange = e => select(+e.target.value)
  $('prev').onclick = () => step(-1)
  $('next').onclick = () => step(1)
  for (const b of all('[data-target]')) b.onclick = () => switchTarget(b.dataset.target)
  for (const b of all('[data-view]')) b.onclick = () => { stop(); view = b.dataset.view; render() }
  $('workbench').addEventListener('click', e => {
    const b = e.target.closest('[data-row]')
    if (!b) return
    const {row:i, col:j} = b.dataset
    select(+i, j == null ? firstIssue(+i) : +j)
    const parent = window.matchMedia('(max-width: 900px)').matches ? 'smallCells' : 'rows'
    const selector = j == null ? '.rowName' : '[data-col="' + j + '"]'
    $(parent).querySelector('[data-row="' + i + '"]' + selector)?.focus({preventScroll:true})
  })
  render()
}
start().catch(error => {
  $('progress').textContent = 'Recording unavailable. Reload to retry.'
  console.error(error)
})
