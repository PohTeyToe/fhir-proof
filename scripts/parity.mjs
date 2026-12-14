import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {inspect} from '../site/validate.mjs'
import {inspect as checkPackage, member} from '../site/cafex.mjs'

// The page script must parse before any parity claim means anything.
execFileSync(process.execPath, ['scripts/assets.mjs'], {stdio:'inherit'})
execFileSync(process.execPath, ['--check', 'site/app.js'])
execFileSync(process.execPath, ['scripts/prescription.mjs'], {stdio:'inherit'})

const read = name => JSON.parse(readFileSync('site/data/' + name + '.json'))
const plan = read('plan')
const fields = read('fields')
let total = 0
for (const name of ['clean', 'planted', 'public']) {
  const report = read(name)
  for (const exchange of report.exchanges) {
    const body = JSON.parse(exchange.body)
    let checks = 0
    const findings = []
    const records = [body, ...(body.entry || []).map(e => e.resource)]
    for (const resource of records) {
      const probe = plan.probes.find(p => p.resource === resource.resourceType)
      const result = inspect(resource, probe, fields[resource.resourceType])
      checks += result.checks
      total++
      for (const f of result.findings) findings.push([resource.resourceType, resource.id, f.field, f.rule])
    }
    assert.equal(checks, exchange.checks, name + ' ' + exchange.request)
    assert.deepEqual(findings, exchange.findings.map(f => [f.resource, f.id, f.field, f.rule]))
  }
}
console.log('Browser and Java agree on all findings and counts across', total, 'records and envelopes.')

// The public packages all exhibit the same four findings. Change each input
// independently so a fixed verdict can't pass just by matching the recordings.
const {packages,r4} = read('cafex/checks')
for (const [version,pkg] of Object.entries(packages)) {
  const check = () => checkPackage(pkg,r4)
  const result = check()
  assert.ok(result.required && !result.matches && result.typo,version)
  assert.equal(result.missing.length,4)
  assert.deepEqual(result.mismatches.map(p => p.path).sort(),[
    'Composition.category','Composition.date','Composition.status','Composition.type','Reference.identifier'
  ])
  pkg.paths.push(member(pkg.identifier.at(-1)).definition.slice(pkg.base.length))
  assert.equal(check().matches,1)
  pkg.identifier[0].text = pkg.identifier[0].text.replace('SHALL','MAY')
  assert.equal(check().required,false)
  pkg.category.text = pkg.category.text.replace('hhttp:','http:')
  assert.equal(check().typo,false)
  pkg.names[0].fields.push('status')
  assert.equal(check().missing.length,3)
  const expression = result.mismatches.find(p => p.path === 'Reference.identifier').lines[2]
  expression.text = expression.text.replace('.identifier','')
  assert.equal(check().mismatches.length,4)
}
console.log('CA:FeX excerpts and changed inputs passed in', Object.keys(packages).length, 'packages.')
