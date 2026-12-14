// Standalone browser copy of the four shape and field checks. No server calls.
export const rules = ['required', 'choice', 'binding', 'shape']

const object = v => v !== null && typeof v === 'object' && !Array.isArray(v)
const complex = t => /^[A-Z]/.test(t) && t !== 'String'

function matches(value, type) {
  if (type === 'boolean') return typeof value === 'boolean'
  if (type === 'decimal') return Number.isFinite(value)
  if (['integer', 'positiveInt', 'unsignedInt'].includes(type)) return Number.isInteger(value)
  return complex(type) ? object(value) && Object.keys(value).length > 0 : typeof value === 'string'
}

function properties(name, spec) {
  return spec.types.map(type => [name.replace('[x]', type[0].toUpperCase() + type.slice(1)), type])
}

function wrongShape(record, present, spec) {
  return present.some(([name, type]) => {
    if (!Object.hasOwn(record, name)) return false
    const v = record[name]
    if (spec.max !== '*') return !matches(v, type)
    return !Array.isArray(v) || v.length === 0 || v.some((item, i) =>
      !(item === null && !complex(type) && object(record['_' + name]?.[i])) && !matches(item, type))
  })
}

export function inspect(record, probe, fields) {
  if (!object(record) || record.resourceType !== probe.resource) {
    throw Error('Keep resourceType set to ' + probe.resource + '.')
  }
  const findings = []
  let checks = 0
  for (const rule of rules) {
    for (const field of probe[rule]) {
      const spec = fields[field]
      const extended = (key, type) => !complex(type) && Array.isArray(record['_' + key]?.extension)
        && record['_' + key].extension.length > 0
      const present = properties(field, spec).filter(([name, type]) =>
        Object.hasOwn(record, name) || extended(name, type))
      if (rule !== 'required' && !present.length) continue
      checks++
      let expected
      if (rule === 'required' && !present.some(([name, type]) => {
        const v = record[name]
        return extended(name, type) || (v != null && (!Array.isArray(v) || v.length > 0))
      })) expected = 'Add ' + field + '.'
      if (rule === 'choice' && present.length > 1) expected = 'Keep one value for ' + field + '.'
      if (rule === 'binding' && [record[field]].flat().some(v =>
        typeof v === 'string' && !spec.codes.includes(v))) {
        expected = 'Use one of ' + spec.codes.join(', ') + '.'
      }
      if (rule === 'shape' && wrongShape(record, present, spec)) {
        expected = 'Expected ' + (spec.max === '*' ? 'an array of ' : 'one ') + spec.types.join(' or ') + '.'
      }
      if (expected) findings.push({field, rule, expected})
    }
  }
  return {checks, findings}
}
