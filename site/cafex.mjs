// The browser and the download script use the same four checks. Each fragment
// is one original JSON member, even in the single-line ballot files.
export function member(line) {
  return JSON.parse('{' + line.text.replace(/,$/, '') + '}')
}

function endpoint(expression) {
  // This deliberately covers only the paths in these seven parameters.
  // where() filters the Reference. It doesn't return the resolved Patient.
  const prefix = 'Bundle.entry[0].resource.as(Composition).'
  if (!expression.startsWith(prefix)) throw Error('Unexpected Bundle path')
  const field = expression.slice(prefix.length)
  if (field === 'subject.where(resolve() is Patient).identifier') return 'Reference.identifier'
  if (field === 'subject.where(resolve() is Patient)') return 'Composition.subject'
  return 'Composition.' + field
}

export function inspect(pkg, r4) {
  const {name, definition, valueCode} = Object.assign({}, ...pkg.identifier.map(member))
  const matches = pkg.paths.filter(path => pkg.base + path === definition).length
  const missing = pkg.names.filter(item => r4.statusMin === 1 && !item.fields.includes('status'))
  const paths = pkg.composition.map(item => {
    const {code, type, expression} = Object.assign({}, ...item.lines.map(member))
    const path = endpoint(expression)
    const result = r4.types[path]
    if (!result || code !== 'composition') throw Error('Unrecognized Composition search')
    return {...item, path, result, mismatch: type === 'reference' && result !== 'Reference'}
  })
  return {
    required: name === 'identifier' && valueCode === 'SHALL',
    matches,
    typo: member(pkg.category).definition.startsWith('hhttp://'),
    missing, paths, mismatches: paths.filter(p => p.mismatch)
  }
}
