import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {inspect} from '../site/validate.mjs'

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
