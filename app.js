import {counter} from './counter.mjs?v=1db754bb0f64'
import {route, animate} from './scene.mjs?v=3e19173fd276'
import {check, target} from './prescription.mjs?v=1449e7f45ebd'

const el = id => document.getElementById(id)
const editor = el('json')
const choices = [...document.querySelectorAll('.choices button')]
const status = {pass:'Pass', fail:'Fail', unknown:'Unverified'}
const render = value => JSON.stringify(value, null, 2)
let data, lab, record, sample, before, syncCounter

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
  const [lead, line, accent, hint] = stories[sample || (before ? 'Patient' : 'Custom')]
  document.querySelector('h1').replaceChildren(lead, node('br',''), line, node('em',accent))
  document.querySelector('.lede').textContent = hint
  gate('base', r4)
  gate('ca', ca)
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
  route(ca === 'pass' ? 'delivered' : ca === 'unknown' ? 'review' : r4 === 'fail' ? 'blocked' : 'hold')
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
  const reset = (key = 'Name') => {
    before = null
    setRecord(structuredClone(lab.samples[key].record),key)
  }
  syncCounter = counter(lab, ref => {
    before = sample
    setRecord({...record, subject:{reference:ref}})
  }, () => reset(before))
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
  el('inspect').onclick = event => {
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
