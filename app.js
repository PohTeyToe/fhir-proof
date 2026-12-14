import {route} from './scene.mjs'
import {check, target} from './prescription.mjs'

const el = id => document.getElementById(id)
const editor = el('json')
const choices = [...document.querySelectorAll('.choices button')]
const status = {pass:'Pass', fail:'Fail', unknown:'Unverified'}
const render = value => JSON.stringify(value, null, 2)
let data, lab, record, sample, before, noteSet, noteIndex

const stories = {
  Name: ['A name alone leaves', 'the chart ', 'unverified.',
    'Venuiti’s slip shows a name. I used a fictional one here. Choose Patient to add a chart link.'],
  Patient: ['One chart link', 'clears ', 'both checks.',
    'This order points to one Patient. Both R4 and the Canadian draft allow that type of reference.'],
  Group: ['A group passes R4', 'but ', 'fails the draft.',
    'R4 allows a group. The Canadian Baseline draft requires a Patient, so the gate stays shut.'],
  Missing: ['No subject means', 'the order ', 'stops.',
    'Both checks require a subject. Choose Patient to restore the link to an individual chart.'],
  Custom: ['Your prescription,', 'checked ', 'locally.',
    'The two checks use the JSON in the editor. Choose a sample subject to replace just that field.']
}

function node(tag, text) {
  const n = document.createElement(tag)
  n.textContent = text
  return n
}

function gate(id, result) {
  const g = el(id)
  g.dataset.state = result
  g.querySelector('b').textContent = status[result]
  g.querySelector('.signal').textContent = {pass:'✓', fail:'×', unknown:'?'}[result]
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
    fixes.append(node('strong', 'Replace ' + field + ' with'))
    for (const code of spec.codes) {
      const b = node('button',code)
      b.onclick = () => {
        setRecord({...record,[field]:code})
        editor.focus({preventScroll:true})
        const at = editor.value.indexOf('\n  "' + field + '": ') + field.length + 7
        editor.setSelectionRange(at,at + code.length + 2)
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
  const [lead, line, accent, hint] = stories[sample || (before ? 'Patient' : 'Custom')]
  document.querySelector('h1').replaceChildren(lead, node('br',''), line, node('em',accent))
  document.querySelector('.lede').textContent = hint
  gate('base', r4)
  gate('ca', ca)
  el('summary').textContent = data.profile.release + ' ' + status[r4] + ' · CA ' + status[ca]
  let message = ca === 'pass' ? 'Patient passes both checks.' : 'This record goes beyond the checks shown here.'
  if (issues.length) message = issues[0].rule === 'canada' ? 'Group rejected.' : issueText(issues[0])
  el('why').textContent = error || message
  el('origin').textContent = sample || before ? 'Independent demo' : 'On this device'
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
  if (error) el('details').append(node('p',error))
  else {
    if (r4 === 'unknown' && nameOnly) {
      const display = node('a','FHIR display text ↗')
      display.href = 'https://hl7.org/fhir/R4/references-definitions.html#Reference.display'
      display.target = '_blank'
      display.rel = 'noreferrer'
      el('details').append(node('p',
        'A name is display text. These checks need a literal link such as Patient/demo to identify the resource type. A name alone stays unverified.'), display)
    } else if (r4 === 'unknown') el('details').append(node('p',
      'Unverified. Use a literal subject such as Patient/demo and a text-only medicine or Medication reference. Extra fields and unresolved references can’t receive a pass.'))
    issues.forEach((issue,i) => evidence(issue, i === 0))
    if (!issues.some(i => i.field === 'subject' && i.rule !== 'canada')) evidence({field:'subject',rule:'info'},!issues.length)
  }
  route(ca === 'pass' ? 'delivered' : ca === 'unknown' ? 'review' : r4 === 'fail' ? 'blocked' : 'hold')
  correction()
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

function quiz({note,expected,suggestion}) {
  el('clue').textContent = note.replace(/Patient\/([a-z])/g, (_, first) => first.toUpperCase())
  const refs = [...new Set(note.match(/\bPatient\/[A-Za-z0-9-]+\b/g))]
  const feedback = el('feedback')
  feedback.textContent = before ? 'Sample updated.' : ''
  el('answers').replaceChildren()
  for (const ref of [...refs, null]) {
    const label = ref?.slice('Patient/'.length)
    const button = node('button', label ? label[0].toUpperCase() + label.slice(1) : 'Can’t tell')
    if (before && ref === expected) button.setAttribute('aria-pressed','true')
    button.onclick = () => {
      const correct = ref === expected
      if (correct && ref && sample && ref === suggestion.reference) applySuggestion()
      feedback.textContent = !correct ? 'Try again. Check who the order is for.' :
        !ref ? 'Right. Leave the chart unchanged.' : before ? 'Correct. Sample updated.' : 'Correct. Your JSON is unchanged.'
    }
    el('answers').append(button)
  }
}

function applySuggestion() {
  const {expected, suggestion} = noteSet.notes[noteIndex]
  if (!sample || !expected || suggestion.reference !== expected) return
  before = sample
  setRecord({...record, subject:{reference:expected}})
}

function correction() {
  quiz(noteSet.notes[noteIndex])
  const {note, rule, expected, suggestion} = noteSet.notes[noteIndex]
  el('transcript').href = 'https://github.com/PohTeyToe/fhir-proof/blob/main/bench/' + noteSet.transcript
  el('noteIndex').textContent = 'Note ' + (noteIndex + 1) + ' of ' + noteSet.notes.length
  el('note').textContent = note
  el('rule').textContent = rule ?? 'No change'
  el('expected').textContent = expected ?? 'No change'
  el('suggest').textContent = suggestion.reference ?? 'No change'
  el('reason').textContent = suggestion.reason.replace(/; (.)/g, (_, c) => '. ' + c.toUpperCase())
  const subject = lab.samples[before || sample]?.record.subject
  const old = subject?.reference ?? subject?.display ?? 'Missing'
  el('diff').textContent = old + ' → ' + (suggestion.reference || old)
  el('diff').hidden = !suggestion.reference || !(sample || before)
  el('apply').hidden = !suggestion.reference || !!before
  el('apply').disabled = !sample || suggestion.reference !== expected
  el('undo').hidden = !before
  el('applied').textContent = before ? 'Applied to the sample.' : !suggestion.reference ?
    'No confirmed chart. Keep the original subject.' : !sample ? 'Reset to a sample to try the change.' : ''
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
  const reset = (key = 'Name') => {
    before = null
    setRecord(structuredClone(lab.samples[key].record),key)
  }
  const selectSet = key => {
    if (before) reset(before)
    noteSet = lab[key]
    noteIndex = key === 'original' ? 1 : noteSet.notes.findIndex(n => n.rule !== n.expected)
    if (noteIndex < 0) noteIndex = 0
    for (const id of ['original','heldout']) el(id).setAttribute('aria-pressed', String(id === key))
    correction()
  }
  for (const id of ['original','heldout']) {
    const {matched, notes} = lab[id]
    el(id).querySelector('span').textContent =
      'Claude ' + matched.model + '/' + notes.length + ' · Rule ' + matched.rule + '/' + notes.length
    el(id).onclick = () => selectSet(id)
  }
  selectSet('original')
  for (const b of choices) b.onclick = () => {
    if (sample) return reset(b.value)
    before = null
    if (b.value === 'Missing') delete record.subject
    else record.subject = structuredClone(lab.samples[b.value].record.subject)
    setRecord(record)
  }
  el('paste').onclick = event => {
    event.preventDefault()
    el('record').scrollIntoView()
    editor.focus({preventScroll:true})
    editor.select()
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
  el('explain').onclick = () => { el('method').open = true }
  for (const id of ['prev','next','backNote','moreNote']) el(id).onclick = () => {
    if (before) reset(before)
    const count = noteSet.notes.length
    noteIndex = (noteIndex + (['next','moreNote'].includes(id) ? 1 : -1) + count) % count
    correction()
  }
  el('apply').onclick = () => {
    applySuggestion()
    el('scene').scrollIntoView({block:'center'})
  }
  el('undo').onclick = () => reset(before)
  el('load').hidden = true
  el('lab').hidden = false
  reset()
}

start().catch(() => {
  el('lab').hidden = true
  el('load').hidden = false
  el('load').textContent = 'Unable to verify the sample data. Reload to try again.'
})
