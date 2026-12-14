import {inspect} from './validate.mjs?v=5a982b17f066'

const literal = /^(?:https?:\/\/[^/\s?#]+\/(?:[^/\s?#]+\/)*)?([A-Z][A-Za-z0-9]*)\/[A-Za-z0-9.-]{1,64}(?:\/_history\/[A-Za-z0-9.-]{1,64})?$/
export const target = ref => typeof ref === 'string' ? literal.exec(ref)?.[1] : undefined

const only = (value, keys) => Object.keys(value).every(key => keys.includes(key))
const string = value => typeof value === 'string' && value.trim().length > 0

// A green result requires positive evidence for this small, documented subset.
function covered(r) {
  if (!only(r, ['resourceType','id','status','intent','priority','subject','medicationReference','medicationCodeableConcept']) ||
      ('id' in r && (typeof r.id !== 'string' || !/^[A-Za-z0-9.-]{1,64}$/.test(r.id))) ||
      !string(r.status) || !string(r.intent) || !only(r.subject, ['reference','type'])) return false
  const med = r.medicationReference
  if (med) return target(med.reference) === 'Medication' && only(med,['reference','type'])
  const concept = r.medicationCodeableConcept
  return concept && string(concept.text) && only(concept,['text'])
}

// The same scoped checks as Prescription.check. Never resolve a reference over the network.
export function check(record, {probe, fields, profile}) {
  const issues = inspect(record, probe, fields).findings.map(({field, rule}) => ({field, rule}))
  const badSubject = () => issues.some(i => i.field === 'subject')
  const add = rule => issues.push({field:'subject', rule})
  let type
  if (!badSubject()) {
    const subject = record.subject
    const ref = subject.reference
    type = target(ref)
    if ('reference' in subject && (typeof ref !== 'string' || !ref.trim())) add('reference')
    const allowed = profile.fields.subject.targets
    if (type && !allowed.includes(type)) add('target')
    else if ('type' in subject && (!allowed.includes(subject.type) || (type && subject.type !== type))) add('type')
  }
  const med = record.medicationReference
  if (med && Object.hasOwn(med, 'type') && med.type !== 'Medication')
    issues.push({field:'medication[x]', rule:'type'})
  const r4 = issues.length ? 'fail' : type && covered(record) ? 'pass' : 'unknown'
  if (type && !profile.canada.targets.includes(type) && !badSubject()) add('canada')
  return {r4, ca: issues.length ? 'fail' : r4, issues}
}
