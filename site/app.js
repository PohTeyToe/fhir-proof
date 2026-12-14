import {check, target} from './prescription.mjs'

const el = id => document.getElementById(id)
const editor = el('json')
const choices = [...document.querySelectorAll('.choices button')]
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const status = {pass:'Pass', fail:'Fail', unknown:'Unverified'}
const render = value => JSON.stringify(value, null, 2)
let data, lab, record, sample, before, noteIndex = 1
let paused = reduced.matches
let animations = []

function node(tag, text) {
  const n = document.createElement(tag)
  n.textContent = text
  return n
}

function playback() {
  el('motion').hidden = reduced.matches || !animations.length
  el('motion').classList.toggle('paused', paused)
  el('playLabel').textContent = paused ? 'Play' : 'Pause'
  for (const a of animations) paused ? a.pause() : a.play()
}

// Stop short of the shop for an incomplete or failed check.
function route() {
  const stop = el('scene').dataset.stop
  const end = {base:6, ca:17, pharmacy:43, none:6}[stop]
  const bird = el('parcel')
  bird.style.transform = 'translateX(' + end + '%)'
  el('shopState').textContent = stop === 'pharmacy' ? 'Accepted' :
    stop === 'none' || el('ca').dataset.state === 'unknown' ? 'Review' : 'On hold'
  for (const a of animations) a.cancel()
  animations = []
  if (!reduced.matches && stop !== 'none') {
    const fly = (id,frames,duration) => el(id).animate(
      frames.map(transform => ({transform})),
      {duration,iterations:Infinity,easing:'ease-in-out',direction:'alternate'})
    animations = [
      fly('parcel', ['translate(' + Math.max(-4,end-18) + '%, 4%) rotate(-4deg)',
        'translate(' + end + '%, -4%) rotate(2deg)'], 2450),
      fly('wing', ['rotate(-39deg) scaleY(.68)', 'rotate(6deg)'], 580),
      fly('letter', ['rotate(12deg)','rotate(31deg)'], 840)
    ]
  }
  playback()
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
    case 'type': return 'The subject type and reference disagree.'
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
    passage = rule === 'type' ? 'If both Reference.type and Reference.reference are populated and Reference.reference is a FHIR URL, both SHALL be consistent.' : 'Reference.reference · string'
  }
  const item = node('details', '')
  item.open = first
  const title = node('summary', rule === 'info' ? 'Allowed subject types' : issueText({field,rule}))
  const path = node('code', 'MedicationRequest.' + field)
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
  gate('base', r4)
  gate('ca', ca)
  el('scene').dataset.stop = error ? 'none' : r4 !== 'pass' ? 'base' : ca !== 'pass' ? 'ca' : 'pharmacy'
  el('summary').textContent = data.profile.release + ' ' + status[r4] + ' · CA ' + status[ca]
  let message = ca === 'pass' ? 'Patient passes both checks.' : 'This record goes beyond the checks shown here.'
  if (issues.length) message = issues[0].rule === 'canada' ? 'Group rejected.' : issueText(issues[0])
  el('why').textContent = error || message
  el('origin').textContent = sample ? 'Sample prescription' : 'On this device'
  el('error').textContent = error
  editor.setAttribute('aria-invalid', String(!!error))
  const ref = record?.subject?.reference
  const type = target(ref)
  const current = record && !('subject' in record) ? 'Missing' : type
  el('reference').textContent = error ? 'Unverified' : current === 'Missing' ? 'Missing' :
    (typeof ref === 'string' && ref ? ref : 'Unverified')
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
    if (r4 === 'unknown') el('details').append(node('p',
      'Unverified. Use a literal subject such as Patient/demo and a text-only medicine or Medication reference. Extra fields and unresolved references can’t receive a pass.'))
    issues.forEach((issue,i) => evidence(issue, i === 0))
    if (!issues.some(i => i.field === 'subject' && i.rule !== 'canada')) evidence({field:'subject',rule:'info'},!issues.length)
  }
  route()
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
  const {expected, suggestion} = lab.notes[noteIndex]
  if (!sample || !expected || suggestion.reference !== expected) return
  before = sample
  setRecord({...record, subject:{reference:expected}})
}

function correction() {
  quiz(lab.notes[noteIndex])
  const {note, literal, suggestion} = lab.notes[noteIndex]
  el('noteIndex').textContent = 'Note ' + (noteIndex + 1) + ' of ' + lab.notes.length
  el('note').textContent = note
  el('literal').textContent = literal ?? 'No change'
  el('suggest').textContent = suggestion.reference ?? 'No change'
  el('reason').textContent = suggestion.reason.replace(/; (.)/g, (_, c) => '. ' + c.toUpperCase())
  const old = lab.samples[before || sample]?.record.subject?.reference ?? 'Missing'
  el('diff').textContent = old + ' → ' + (suggestion.reference || old)
  el('diff').hidden = !suggestion.reference || !(sample || before)
  el('apply').hidden = !suggestion.reference || !!before
  el('apply').disabled = !sample || suggestion.reference !== lab.notes[noteIndex].expected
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
  for (const {record, result} of Object.values(lab.samples)) {
    if (render(check(record,data)) !== render(result)) throw Error('Sample mismatch')
  }
  document.querySelectorAll('[data-release]').forEach(n => n.textContent = profile.release)
  el('baseSource').href = profile.fields.subject.url
  el('caSource').href = profile.canada.url
  el('draft').textContent = profile.canada.status
  el('transcript').href = 'https://github.com/PohTeyToe/fhir-proof/blob/main/bench/' + lab.transcript
  const {model,literal} = lab.matched
  el('score').textContent = 'Exact matches with the answer key: Claude ' + model + '/' + lab.notes.length +
    ', unique-reference rule ' + literal + '/' + lab.notes.length + '.'
  const reset = (key = 'Group') => {
    before = null
    setRecord(structuredClone(lab.samples[key].record),key)
  }
  for (const b of choices) b.onclick = () => {
    if (sample) return reset(b.value)
    before = null
    if (b.value === 'Missing') delete record.subject
    else record.subject = {reference:b.value + '/demo'}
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
  el('motion').onclick = () => { paused = !paused; playback() }
  reduced.onchange = () => { paused = reduced.matches; playback(); route() }
  el('explain').onclick = () => { el('method').open = true }
  for (const id of ['prev','next','backNote','moreNote']) el(id).onclick = () => {
    if (before) reset(before)
    noteIndex = (noteIndex + (['next','moreNote'].includes(id) ? 1 : -1) + lab.notes.length) % lab.notes.length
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
