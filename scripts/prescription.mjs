import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {check} from '../site/prescription.mjs'

const read = path => JSON.parse(readFileSync(path))
const data = file => read('site/data/' + file + '.json')
const lab = data('lab')
const cases = read('bench/notes.json')
const run = read('bench/' + lab.transcript)
const replies = JSON.parse(run.output)
const spec = {
  probe:data('plan').probes.find(p => p.resource === 'MedicationRequest'),
  profile:data('profile'), fields:data('fields').MedicationRequest
}
assert.equal(run.model, lab.model)
assert.equal(lab.notes.length, cases.length)
assert.equal(replies.length, cases.length)
let model = 0, literal = 0
for (const [i, {note, expected}] of cases.entries()) {
  const refs = [...new Set(note.match(/\bPatient\/[A-Za-z0-9-]+\b/g))]
  const guess = refs.length === 1 ? refs[0] : null
  assert.deepEqual(lab.notes[i], {note, expected, literal:guess, suggestion:replies[i]})
  assert.ok(replies[i].reference === null || refs.includes(replies[i].reference))
  if (guess === expected) literal++
  if (replies[i].reference === expected) model++
}
assert.deepEqual(lab.matched, {model,literal})
console.log('Exact decisions on', cases.length, 'notes:', {model,literal})

const good = lab.samples.Patient.record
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
  [{subject:{reference:'Patient/x',type:'http://hl7.org/fhir/StructureDefinition/Patient'}},'pass','pass'],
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
  [{extra:true}, 'unknown','unknown']
]
const rows = Object.values(lab.samples)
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
