import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {check} from '../site/prescription.mjs'
import {byContext, canApprove, inNote, verifySet} from '../site/context.mjs'

const read = path => JSON.parse(readFileSync(path))
const data = file => read('site/data/' + file + '.json')
const lab = data('lab')
const spec = {
  probe:data('plan').probes.find(p => p.resource === 'MedicationRequest'),
  profile:data('profile'), fields:data('fields').MedicationRequest
}
for (const [file, set] of [['notes', lab.original], ['heldout', lab.heldout]]) {
  verifySet(set)
  const cases = read('bench/' + file + '.json')
  const run = read('bench/' + set.transcript)
  const replies = JSON.parse(run.output)
  assert.equal(run.model, set.model)
  assert.equal(lab.original.model, set.model)
  assert.ok(run.input.endsWith(JSON.stringify(cases.map(c => c.note))))
  assert.equal(set.notes.length, cases.length)
  assert.equal(replies.length, cases.length)
  let model = 0, rule = 0, abstain = 0
  for (const [i, {note, expected}] of cases.entries()) {
    const refs = new Set(note.match(/\bPatient\/[A-Za-z0-9-]+\b/g))
    const guess = set.notes[i].rule
    assert.equal(byContext(note), guess, note)
    assert.deepEqual(set.notes[i], {note, expected, rule:guess, suggestion:replies[i]})
    for (const ref of [guess, replies[i].reference, expected]) assert.ok(ref === null || refs.has(ref))
    if (guess === expected) rule++
    if (replies[i].reference === expected) model++
    if (expected === null) abstain++
  }
  assert.deepEqual(set.matched, {model,rule})
  console.log(file, cases.length, 'exact matches:', {model,rule,abstain})
}

const callback = lab.heldout.notes[3]
assert.deepEqual(callback.note.match(/Patient\/\w+/g), ['Patient/creek','Patient/frost'])
assert.equal(callback.suggestion.reference, 'Patient/creek')
assert.ok(canApprove(callback))
for (const reference of ['Patient/frost', 'Patient/birch']) {
  assert.equal(inNote(callback.note, reference), reference === 'Patient/frost')
  assert.equal(canApprove({...callback, suggestion:{reference}}), false)
}
console.log('Held-out note 4: Creek matches the key. Frost appears but differs. Birch is absent.')

const bad = structuredClone(lab.heldout)
bad.notes[0].suggestion.reference = 'Patient/not-in-this-note'
assert.throws(() => verifySet(bad), /Missing chart/)
assert.equal(byContext('Patient/maple will collect it for Patient/fern.'), 'Patient/fern')
assert.equal(byContext('Use Patient/maple?'), null)
assert.equal(byContext('Assign the next available chart.'), null)

const good = {...lab.samples.Patient.record}
delete good.id // Keep the original fixtures independent of the new example slip.
const ref = reference => ({subject:{reference}})
const inputs = [
  [{}, 'pass','pass'],
  [ref('Group/ward'), 'pass','fail'],
  [ref('https://example.org/site/Group/ward/_history/1'), 'pass','fail'],
  [ref('Practitioner/b'), 'fail','fail'],
  [ref('#contained'), 'unknown','unknown'],
  [ref('Patient/'), 'unknown','unknown'],
  [ref(false), 'fail','fail'],
  [{subject:{reference:'Patient/x',type:'Group'}}, 'fail','fail'],
  [{subject:{reference:'Patient/x',type:'http://hl7.org/fhir/StructureDefinition/Patient'}},'fail','fail'],
  [{subject:{identifier:{value:'unknown'}}}, 'unknown','unknown'],
  [{subject:null}, 'fail','fail'],
  [{subject:[]}, 'fail','fail'],
  [{status:'wobbly'}, 'fail','fail'],
  [{intent:false}, 'fail','fail'],
  [{status:undefined,_status:{extension:[{}]}}, 'unknown','unknown'],
  [{authoredOn:'yesterday'}, 'unknown','unknown'],
  [{id:'bad id'}, 'unknown','unknown'],
  [{medicationReference:{reference:'Medication/x'}}, 'fail','fail'],
  [{medicationCodeableConcept:{}}, 'fail','fail'],
  [{medicationCodeableConcept:undefined,medicationReference:{reference:'Medication/x'}}, 'pass','pass'],
  [{medicationCodeableConcept:{text:''}}, 'unknown','unknown'],
  [{extra:true}, 'unknown','unknown'],
  [{subject:{reference:'https://example.org/fhir/Patient/x',type:'Patient'}},'pass','pass'],
  [{subject:{display:'Example Patient',type:'Patient'}},'unknown','unknown'],
  [{subject:{reference:'Group/x',type:'http://hl7.org/fhir/StructureDefinition/Group'}},'fail','fail'],
  [{medicationCodeableConcept:undefined,medicationReference:{reference:'Medication/x',type:'Medication'}},'pass','pass'],
  [{medicationCodeableConcept:undefined,medicationReference:{reference:'Medication/x',type:'http://hl7.org/fhir/StructureDefinition/Medication'}},'fail','fail']
]
const rows = Object.values(lab.samples)
assert.deepEqual(lab.samples.Name.result, {r4:'unknown',ca:'unknown',issues:[]})
for (const key of ['Patient','Group','Missing']) {
  const {record:{id,...record},result} = lab.samples[key]
  rows.push({record,result})
}
for (const [edit,r4,ca] of inputs) {
  const record = JSON.parse(JSON.stringify({...good,...edit}))
  const result = check(record,spec)
  assert.deepEqual([result.r4,result.ca],[r4,ca],JSON.stringify(edit))
  rows.push({record,result})
}
assert.throws(() => check({resourceType:'Patient'},spec))
const port = process.env.PROOF_PORT || '8080'
assert.match(port,/^\d+$/)
const online = process.argv.includes('--api')
for (const {record,result} of rows) {
  assert.deepEqual(check(record,spec),result)
  if (online) {
    const response = await fetch('http://127.0.0.1:' + port + '/api/prescription', {
      method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(record)
    })
    assert.equal(response.status,200)
    assert.deepEqual(await response.json(),result,JSON.stringify(record))
  }
}
console.log(rows.length, online ? 'prescriptions matched the Spring endpoint.' : 'browser results checked against samples and expected outcomes.')
