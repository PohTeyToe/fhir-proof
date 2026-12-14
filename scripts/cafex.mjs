// Run from the repo root. --replay downloads fresh packages but reads the
// committed compact reports instead of launching Java.
import assert from 'node:assert/strict'
import {execFileSync, spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {inspect, member} from '../site/cafex.mjs'

const versions = {
  '2.0.0': 'e80db788a2a30586622d9c643368291aa5612c16a617a42f7d6496f72e67dc39',
  '2.1.0-DFT-Ballot': '51f8230e42303afbc131338dc5fa770d57ea6c0b7ecdff3cf28ce231c40a93de',
  '2.2.0-DFT': '128e4b90aebd9e11745b7361e0608a2984c6818a95634bd38defc718fac5ac81',
  '2.2.0-DFT-Ballot': '67fb686e001e3cec3685c62ba41218d8e804ea7dad4f58512bbcbebdf41b81da'
}
const output = 'site/data/cafex'
const replay = process.argv.includes('--replay')
const cli = '7.0.10'
const read = path => readFileSync(path, 'utf8')

async function download(url, sha) {
  const response = await fetch(url)
  if (!response.ok) throw Error(url + ' returned ' + response.status)
  const bytes = Buffer.from(await response.arrayBuffer())
  assert.equal(createHash('sha256').update(bytes).digest('hex'), sha, url + ' changed')
  return bytes
}

async function definitions() {
  // scripts/catalog.py already pins the R4 resource definitions. Reference
  // is a datatype, outside that catalog.
  const db = JSON.parse(read('spec/catalog.json'))
  const reference = JSON.parse(await download('https://hl7.org/fhir/R4/reference.profile.json',
    '3b47c6c5fe3239c2f909c8f42f9237071e31ead2946f731b58fdce45e53f9894'))
  const types = {}
  for (const key of ['author','category','date','status','subject','type']) {
    const {types: codes} = db.Composition[key]
    assert.equal(codes.length, 1)
    types['Composition.' + key] = codes[0]
  }
  types['Reference.identifier'] = reference.snapshot.element.find(e => e.path === 'Reference.identifier').type[0].code
  return {types, statusMin:db.SearchParameter.status.min}
}

// Locate a scalar member in the original text, without reformatting the
// single-line ballots. The selected values below are all unescaped strings.
function excerpt(text, key, value, from = 0, to = text.length) {
  const matches = [...text.matchAll(new RegExp('"' + key + '"\\s*:\\s*"[^"]*",?', 'g'))]
    .filter(m => m.index >= from && m.index < to && member({text:m[0]})[key] === value)
  assert.equal(matches.length, 1, key + ' ' + value)
  const [match] = matches
  const before = text.slice(0,match.index)
  return {line:before.split('\n').length, column:match.index - before.lastIndexOf('\n'), text:match[0]}
}

function extract(dir, version) {
  const files = readdirSync(join(dir,'package')).sort()
  const base = 'http://fhir.infoway-inforoute.ca/io/cafex/'
  const paths = [], names = [], composition = []
  const server = read(join(dir,'package/cafex-server.json'))
  const resources = JSON.parse(server).rest[0].resource
  const parameter = (type, name) => resources.find(r => r.type === type).searchParam.find(p => p.name === name)
  const patient = parameter('Patient','identifier')
  const expectation = patient.extension.find(e => e.url === 'http://hl7.org/fhir/StructureDefinition/capabilitystatement-expectation')
  const end = server.indexOf(patient.definition)
  const start = server.lastIndexOf('"extension"',end)
  const identifier = [
    excerpt(server,'valueCode',expectation.valueCode,start,end),
    excerpt(server,'name',patient.name,start,end),
    excerpt(server,'definition',patient.definition)
  ]
  const category = excerpt(server,'definition',parameter('DiagnosticReport','category').definition)
  let typos = 0
  for (const file of files) {
    const text = read(join(dir,'package',file))
    const doc = JSON.parse(text)
    typos += text.split('hhttp://').length - 1
    if (file === 'package.json') assert.equal(doc.version,version)
    if (!doc.resourceType) continue
    assert.ok(doc.url.startsWith(base))
    paths.push(doc.url.slice(base.length))
    if (doc.resourceType !== 'SearchParameter') continue
    if (doc.id.startsWith('cafex-bundle-composition-')) {
      assert.deepEqual(doc.base, ['Bundle'])
      const lines = ['code','type','expression'].map(k => excerpt(text,k,doc[k]))
      composition.push({file, lines})
    }
    if (doc.type === 'string') names.push({file, id:excerpt(text,'id',doc.id), fields:Object.keys(doc)})
  }
  assert.equal(typos,1)
  return {base, paths, identifier, category, names, composition}
}

function validate(dir, version, pkg) {
  const files = ['cafex-server.json', ...pkg.names.map(n => n.file), ...pkg.composition.map(c => c.file)]
  const report = output + '/' + version + '.txt'
  if (!replay) {
    const run = spawnSync('java', ['-Xmx1536m','-Duser.language=en','-jar','../validator_cli.jar',
      ...files.map(f => 'package/' + f), '-version','4.0.1','-ig',dir + '.tgz','-tx','n/a',
      '-output-style','compact','-output','output.txt'], {cwd:dir,stdio:'inherit'})
    if (run.error) throw run.error
    assert.equal(run.status,1,'Expected validation errors')
  }
  const raw = read(replay ? report : join(dir,'output.txt'))
  const sections = raw.split(/^package\//m).slice(1)
  assert.deepEqual(sections.map(s => s.split(' ')[0]),files)
  const message = (section, token) => section.split(/\r?\n/).find(l => l.includes(token))?.split(/: (?=Information - |Error - )/)[1]
  const identifier = message(sections[0],member(pkg.identifier.at(-1)).definition)
  assert.match(identifier,/^Information - A definition could not be found for Canonical URL/)
  const errors = sections.slice(1,1 + pkg.names.length).map(s => message(s,'SearchParameter.status:'))
  assert.equal(new Set(errors).size,1)
  assert.match(errors[0],/^Error - SearchParameter.status: minimum required = 1, but only found 0/)
  assert.doesNotMatch(raw,/hhttp:|SearchParameter\.expression/)
  if (!replay) writeFileSync(report,raw)
  return {identifier,status:errors[0]}
}

async function run(temp) {
  mkdirSync(output,{recursive:true})
  const r4 = await definitions()
  if (!replay) writeFileSync(join(temp,'validator_cli.jar'),await download(
    'https://github.com/hapifhir/org.hl7.fhir.core/releases/download/' + cli + '/validator_cli.jar',
    'ffbde7e60e6a949a0bc6f73461732f06f47fad96e2df13bd95094c83e5143e37'))
  const packages = {}
  for (const [version,sha] of Object.entries(versions)) {
    const dir = join(temp,version)
    mkdirSync(dir)
    writeFileSync(dir + '.tgz',await download('https://packages.simplifier.net/ca.infoway.io.cafex/' + version,sha))
    execFileSync('tar',['-xzf',dir + '.tgz','-C',dir])
    const pkg = extract(dir,version)
    const result = inspect(pkg,r4)
    assert.ok(result.required && !result.matches && result.typo)
    assert.deepEqual(result.missing.map(n => n.file),['cafex-patient-family.json','cafex-patient-given.json',
      'cafex-patient-name.json','cafex-practitioner-name.json'])
    assert.equal(result.paths.length,7)
    assert.equal(result.mismatches.length,5)
    pkg.messages = validate(dir,version,pkg)
    packages[version] = pkg
    console.log(version, pkg.paths.length, 'URLs, identifier unresolved, hhttp once, 4 missing status, 5/7 mismatches',
      result.mismatches.map(p => p.path + '=' + p.result).join(', '))
  }
  writeFileSync(output + '/checks.json', JSON.stringify({cli,r4,packages},null,2) + '\n')
}

const temp = mkdtempSync(join(tmpdir(),'rx-cafex-'))
try {
  await run(temp)
} finally {
  rmSync(temp,{recursive:true,force:true})
}
