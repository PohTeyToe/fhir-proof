import {inspect, member} from './cafex.mjs?v=1395c5741b05'

const el = id => document.getElementById(id)
const dataDir = './data/cafex/'

function link(url, title) {
  const a = document.createElement('a')
  a.href = url
  a.textContent = title + ' ↗'
  a.target = '_blank'
  a.rel = 'noreferrer'
  return a
}

function showFile(check, version, file, lines) {
  const source = 'https://simplifier.net/packages/ca.infoway.io.cafex/' + version + '/files/package/'
  const code = document.createElement('code')
  for (const {line,column,text} of lines) {
    const number = document.createElement('span')
    number.textContent = line === 1 ? '1:' + column : String(line)
    number.title = 'Line ' + line + ', column ' + column
    const value = document.createElement('span')
    value.textContent = text
    code.append(number,value)
  }
  check.querySelector('.evidence').replaceChildren(link(source + file + '#json',file),code)
}

function choose(id, items, label, show) {
  const select = el(id)
  const previous = select.value
  select.replaceChildren(...items.map(item => new Option(label(item),item.file)))
  if (items.some(item => item.file === previous)) select.value = previous
  select.onchange = () => show(items[select.selectedIndex])
  select.onchange()
}

function render(data, version) {
  const pkg = data.packages[version]
  const result = inspect(pkg,data.r4)
  const {required,matches,typo,missing,paths,mismatches} = result
  for (const button of el('versions').children)
    button.setAttribute('aria-pressed', String(button.value === version))
  el('lookup').textContent = version + ' · ' + matches + ' of ' + pkg.paths.length + ' resource URLs in this package match'

  const identifier = el('identifierCheck')
  identifier.querySelector('summary').textContent = 'Patient?identifier' + (required ? ' support is required' : ' support is optional')
  showFile(identifier,version,'cafex-server.json',pkg.identifier)
  const category = el('categoryCheck')
  category.querySelector('summary').textContent = 'DiagnosticReport category URL starts with ' + (typo ? 'hhttp://' : 'http://')
  showFile(category,version,'cafex-server.json',[pkg.category])
  const status = el('statusCheck')
  status.querySelector('summary').textContent = missing.length + ' name searches lack a status'
  choose('nameParam',missing, n => member(n.id).id.slice('cafex-'.length),
    n => showFile(status,version,n.file,[n.id]))
  for (const [check,message] of [[identifier,pkg.messages.identifier],[status,pkg.messages.status]]) {
    check.querySelector('.validator').textContent = 'Recorded HL7 validator ' + data.cli
    check.querySelector('samp').textContent = message
  }
  const composition = el('compositionCheck')
  composition.querySelector('summary').textContent = mismatches.length + ' of ' + paths.length + ' Composition paths don’t return a Reference'
  const sorted = [...mismatches, ...paths.filter(p => !p.mismatch)]
  choose('pathParam',sorted, p => p.file.slice('cafex-bundle-composition-'.length,-5) + ' → ' + p.result, p => {
    showFile(composition,version,p.file,p.lines)
    const resource = p.path.startsWith('Reference.') ? 'references' : 'composition'
    const definition = 'https://hl7.org/fhir/R4/' + resource + '-definitions.html#' + p.path
    el('pathType').replaceChildren(link(definition,p.path), ' has type ', p.result, p.mismatch ? '. This result does not match the declared reference search type.' : '. This one matches.')
  })
  el('packageSource').href = 'https://packages.simplifier.net/ca.infoway.io.cafex/' + version
  el('rawReport').href = dataDir + version + '.txt'
  el('findings').hidden = false
}

async function start() {
  const response = await fetch(dataDir + 'checks.json')
  if (!response.ok) throw Error('Package excerpts unavailable')
  const data = await response.json()
  for (const version of Object.keys(data.packages)) {
    const button = document.createElement('button')
    button.textContent = button.value = version
    button.onclick = () => render(data,version)
    el('versions').append(button)
  }
  render(data,'2.0.0')
}

start().catch(() => {
  el('versions').hidden = true
  el('lookup').textContent = 'Couldn’t load the CA:FeX checks. Reload to try again.'
})
