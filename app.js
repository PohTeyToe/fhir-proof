import {counter, short} from './counter.mjs?v=0ab1a0ebbcf2'
import {canApprove, inNote} from './context.mjs?v=2546ec8b4f5a'
import {route, animate} from './scene.mjs?v=1ff0f2ddb35c'
import {check, target} from './prescription.mjs?v=1449e7f45ebd'

const el = id => document.getElementById(id)
const editor = el('json')
const choices = [...document.querySelectorAll('.subjects button')]
const status = {pass:'Pass', fail:'Fail', unknown:'Unverified'}
const render = value => JSON.stringify(value, null, 2)
let data, lab, record, sample, before, syncCounter

function node(tag, text) {
  const n = document.createElement(tag)
  n.textContent = text
  return n
}

// The two test proposals never replace Claude's recording or enter the order.
function review(testRef) {
  const row = before?.row ?? lab.heldout.notes[3]
  const ref = testRef || row.suggestion.reference
  const name = short(ref)
  const found = inNote(row.note, ref)
  const stop = before ? 'delivered' : !found ? 'blocked' : ref !== row.expected ? 'hold' : 'review'
  const [lead, line, accent] = {
    review: ['AI chose the right patient.', 'Java accepted ', 'both IDs.'],
    hold: [name + ' is in the note.', 'It’s the ', 'wrong chart.'],
    blocked: ['Java blocked ' + name + '.', 'It’s ', 'not in the note.'],
    delivered: ['You approved ' + name + '.', 'Rx ', 'delivered.']
  }[stop]
  document.querySelector('h1 span').replaceChildren(lead, node('br',''), line, node('em',accent))
  const parts = row.note.split(ref)
  const note = el('callback')
  note.replaceChildren(parts[0])
  for (const part of parts.slice(1)) {
    const mark = node('mark', ref)
    mark.dataset.chosen = 'true'
    note.append(mark, part)
  }
  const source = el('proposalSource')
  const set = lab.original.notes.includes(row) ? lab.original : lab.heldout
  source.textContent = testRef ? 'Test proposal ↗' : 'Claude · recording ↗'
  source.href = 'https://github.com/PohTeyToe/fhir-proof/blob/main/' + (testRef
    ? 'src/test/java/dev/fhirproof/PrescriptionTest.java#L53-L65' : 'bench/' + set.transcript)
  el('proposal').textContent = name
  el('idCheck').dataset.state = found ? 'pass' : 'fail'
  el('idCheck').querySelector('b').textContent = found ? 'In note' : 'ID absent'
  el('idCheck').querySelector('.signal').textContent = found ? '✓' : '×'
  const action = el('approve')
  action.querySelector('span').textContent = before ? 'Undo approval' : testRef ? 'Back to Creek' : 'Approve Creek'
  action.disabled = !before && !sample && !testRef
  action.dataset.mode = before ? 'undo' : testRef ? 'back' : 'approve'
  action.onclick = before ? undo : testRef ? () => review() : () => approve(row)
  for (const id of ['frost','birch']) {
    el(id).hidden = !!before || !sample
    el(id).setAttribute('aria-pressed', String(testRef === 'Patient/' + id))
  }
  el('viewOrder').hidden = !!sample
  el('viewOrder').textContent = before ? 'See the JSON ↓' : 'Reset in editor ↓'
  route(stop)
}

function approve(row) {
  if (!sample || !canApprove(row)) return
  before = {sample, row}
  setRecord({...record, subject:{reference:row.suggestion.reference}})
}

function reset(key = 'Group') {
  before = null
  setRecord(structuredClone(lab.samples[key].record),key)
}

function undo() {
  reset(before.sample)
}

function issueText({field,rule}) {
  const spec = data.fields[field]
  switch (rule) {
    case 'required': return field === 'subject' ? 'Both checks require a subject.' : 'Add the required ' + field + ' field.'
    case 'choice': return 'Keep only one form of ' + field + '.'
    case 'binding': return 'Choose a listed ' + field + ' code.'
    case 'shape': return 'Expected ' + (spec.max === '*' ? 'an array of ' : 'one ') + spec.types.join(' or ') + '.'
    case 'reference': return 'Use a nonempty string for subject.reference.'
    case 'type': return field === 'subject' ? 'Use the matching resource code in subject.type.' : 'Use Medication in medicationReference.type.'
    case 'target': return 'The subject must reference a Patient or Group.'
    case 'canada': return 'Use a Patient reference.'
  }
}

function highlight(field) {
  const prefix = '\n  ' + JSON.stringify(field) + ': '
  const at = editor.value.indexOf(prefix)
  if (at < 0) return
  const start = at + prefix.length
  const length = JSON.stringify(record[field]).length
  editor.focus({preventScroll:true})
  editor.setSelectionRange(start,start + length)
  editor.scrollTop = (editor.value.slice(0,start).split('\n').length - 3) * parseFloat(getComputedStyle(editor).lineHeight)
}

function evidence({field, rule}, first) {
  const {profile, fields} = data
  const spec = fields[field]
  const row = profile.fields[field]
  let link = row.url
  let name = 'FHIR ' + profile.release + ' ↗'
  let passage = spec.min + '..' + spec.max + ' ' + spec.types.join(' | ')
  if (field === 'subject') passage += '(' + row.targets.join(' | ') + ')'
  let explanation = row.definition
  if (rule === 'binding') passage = 'Required · ' + spec.codes.join(' | ')
  if (rule === 'canada') {
    name = 'Canadian draft ↗'
    link = profile.canada.url
    explanation = 'The Canadian profile narrows the allowed subject to the Patient profile.'
    passage = 'targetProfile · ' + profile.canada.targetProfile
  }
  if (rule === 'type' || rule === 'reference') {
    link = 'https://hl7.org/fhir/R4/references-definitions.html#Reference.' + rule
    passage = 'Reference.reference · string'
    if (rule === 'type') {
      link = 'https://hl7.org/fhir/R4/references.html#type'
      explanation = 'R4 uses a resource code here. The reference itself can be an absolute URL.'
      const code = field === 'subject' ? target(record.subject.reference) ?? 'Patient' : 'Medication'
      passage = '"type": "' + code + '"'
    }
  }
  const item = node('details', '')
  item.open = first
  const title = node('summary', rule === 'info' ? 'Allowed subject types' : issueText({field,rule}))
  const fieldPath = rule === 'type' ? (field === 'subject' ? 'subject.type' : 'medicationReference.type') : field
  const path = node('code', 'MedicationRequest.' + fieldPath)
  const a = node('a', name)
  a.href = link
  a.rel = 'noreferrer'
  a.target = '_blank'
  item.append(title, path, node('p', explanation), node('samp', passage), a)
  if (rule === 'binding') {
    const fixes = node('div','')
    fixes.className = 'fixes'
    const find = node('button','Find ' + field + ' in JSON ↑')
    find.onclick = () => {
      editor.value = render(record)
      highlight(field)
      editor.scrollIntoView({block:'center'})
    }
    fixes.append(find, node('strong', 'Replace ' + field + ' with'))
    for (const code of spec.codes) {
      const b = node('button',code)
      b.onclick = () => {
        before = null
        setRecord({...record,[field]:code})
        highlight(field)
        el('record').scrollIntoView()
      }
      fixes.append(b)
    }
    item.append(fixes)
  }
  el('details').append(item)
}

function draw(result, error = '') {
  const {r4,ca,issues} = result
  for (const [id,key] of [['r4Mark',r4],['caMark',ca]]) {
    const mark = el(id)
    if (mark.dataset.state === key) continue
    mark.textContent = status[key]
    mark.dataset.state = key
    for (const a of mark.getAnimations()) a.cancel()
    if (key !== 'unknown') animate(mark,[{opacity:0,scale:1.18},{opacity:1,scale:1}],230)
  }
  el('break').disabled = !record || record.status === 'ready'
  el('summary').textContent = data.profile.release + ' ' + status[r4] + ' · CA ' + status[ca]
  let message = ca === 'pass' ? 'The subject points to a Patient.' : 'This record goes beyond the checks shown here.'
  if (issues.length) message = issues[0].rule === 'canada' ? 'R4 allows Group. The draft requires Patient.' : issueText(issues[0])
  el('why').textContent = error || message
  el('error').textContent = error
  editor.setAttribute('aria-invalid', String(!!error))
  const ref = record?.subject?.reference
  const type = target(ref)
  const nameOnly = !ref && typeof record?.subject?.display === 'string'
  const current = nameOnly ? 'Name' : record && !('subject' in record) ? 'Missing' : type
  el('subjectField').textContent = nameOnly ? 'subject.display' : 'subject.reference'
  if (nameOnly && !issues.length) el('why').textContent = 'A display name does not tell us the reference type.'
  el('reference').textContent = error ? 'Unverified' : current === 'Missing' ? 'Missing' :
    nameOnly ? record.subject.display : (typeof ref === 'string' && ref ? ref : 'Unverified')
  el('reference').title = el('reference').textContent
  for (const b of choices) {
    b.disabled = !!error
    b.setAttribute('aria-pressed', String(current === b.value))
  }
  el('copy').disabled = !!error
  el('copy').textContent = 'Copy JSON'
  el('details').replaceChildren()
  if (!error) {
    if (r4 === 'unknown' && nameOnly) {
      const display = node('a','FHIR display text ↗')
      display.href = 'https://hl7.org/fhir/R4/references-definitions.html#Reference.display'
      display.target = '_blank'
      display.rel = 'noreferrer'
      el('details').append(node('p',
        'Try a literal reference like Patient/demo. A display name gives the reader a label but leaves the resource type open.'), display)
    } else if (r4 === 'unknown') el('details').append(node('p',
      'Unverified. Use a literal subject such as Patient/demo and a text-only medicine or Medication reference. Extra fields and unresolved references can’t receive a pass.'))
    issues.forEach((issue,i) => evidence(issue, i === 0))
    if (!issues.some(i => i.field === 'subject' && i.rule !== 'canada')) evidence({field:'subject',rule:'info'},!issues.length)
  }
  review()
  syncCounter({record, sample, before})
}

function setRecord(value, key = '', write = true) {
  record = value
  sample = key
  if (write) editor.value = render(record)
  draw(key ? lab.samples[key].result : check(record,data))
}

function readEditor() {
  before = null
  sample = ''
  let value
  try { value = JSON.parse(editor.value) } catch { /* keep the edit intact */ }
  if (value?.resourceType === 'MedicationRequest') return setRecord(value, '', false)
  record = null
  draw({r4:'unknown',ca:'unknown',issues:[]}, value === undefined
    ? 'Enter valid JSON to check this record.' : 'Use a MedicationRequest resource.')
}

async function start() {
  const [profile, plan, specs, saved] = await Promise.all(['profile','plan','fields','lab'].map(async file => {
    const response = await fetch('./data/' + file + '.json')
    if (!response.ok) throw Error('Missing checker data')
    return response.json()
  }))
  data = {profile, probe:plan.probes.find(p => p.resource === 'MedicationRequest'), fields:specs.MedicationRequest}
  lab = saved
  el('slip').textContent = '#' + lab.samples.Name.record.id
  for (const {record, result} of Object.values(lab.samples)) {
    if (render(check(record,data)) !== render(result)) throw Error('Sample mismatch')
  }
  document.querySelectorAll('[data-release]').forEach(n => n.textContent = profile.release)
  el('baseSource').href = profile.fields.subject.url
  el('caSource').href = profile.canada.url
  el('draft').textContent = profile.canada.status
  syncCounter = counter(lab, approve, undo)
  for (const id of ['frost','birch']) el(id).onclick = () => review('Patient/' + id)
  for (const b of choices) b.onclick = () => {
    if (sample || before) return reset(b.value)
    before = null
    if (b.value === 'Missing') delete record.subject
    else record.subject = structuredClone(lab.samples[b.value].record.subject)
    setRecord(record)
  }
  el('paste').onclick = event => {
    event.preventDefault()
    el('json').scrollIntoView({block:'center'})
    editor.focus({preventScroll:true})
    editor.select()
  }
  el('viewOrder').onclick = el('inspect').onclick = event => {
    if (!before) return
    event.preventDefault()
    el('record').scrollIntoView()
    const ref = JSON.stringify(record.subject.reference)
    const at = editor.value.lastIndexOf(ref)
    editor.focus({preventScroll:true})
    editor.setSelectionRange(at, at + ref.length)
    editor.scrollTop = editor.scrollHeight
  }
  el('reset').onclick = () => reset()
  el('copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText(editor.value)
      el('copy').textContent = 'Copied'
    } catch {
      editor.select()
      el('copy').textContent = 'Copy selection'
    }
  }
  editor.oninput = readEditor
  el('break').onclick = () => {
    before = null
    setRecord({...record, status:'ready'})
    highlight('status')
    el('record').scrollIntoView()
  }
  el('load').hidden = true
  el('lab').hidden = false
  reset()
}

start().catch(() => {
  el('lab').hidden = true
  el('load').hidden = false
  el('load').textContent = 'Unable to verify the sample data. Reload to try again.'
})
