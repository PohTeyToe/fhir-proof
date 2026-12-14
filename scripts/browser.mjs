import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {mkdirSync} from 'node:fs'

const {chromium} = createRequire(import.meta.url)('playwright-core')
const url = process.argv[2] || 'http://127.0.0.1:8080/'
mkdirSync('target', {recursive:true})

// Compare real pixels in the illustrated part of the viewport, independent of animation APIs.
async function changed(page, a, b) {
  return page.evaluate(async images => {
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    const [first, last] = await Promise.all(images.map(async src => {
      const img = new Image()
      img.src = 'data:image/png;base64,' + src
      await img.decode()
      canvas.width = img.width
      canvas.height = img.height
      ctx.drawImage(img,0,0)
      return ctx.getImageData(0,0,img.width,img.height).data
    }))
    let count = 0
    for (let i = 0; i < first.length; i += 4) {
      if (Math.abs(first[i]-last[i])+Math.abs(first[i+1]-last[i+1])+Math.abs(first[i+2]-last[i+2]) > 65)
        count++
    }
    return count / (first.length / 4)
  }, [a.toString('base64'), b.toString('base64')])
}

async function exercise(browser, width, height) {
  const page = await browser.newPage({viewport:{width,height}})
  page.setDefaultTimeout(8000)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  const q = selector => page.locator(selector)
  const click = selector => q(selector).click()
  const text = selector => q(selector).innerText()
  const sample = async (value, summary, sign) => {
    await click('.choices [value="' + value + '"]')
    assert.equal(await text('#summary'), summary)
    assert.equal(await text('#shopState'), sign)
    assert.equal((await text('h1')).includes('unverified'), value === 'Name')
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  }
  await page.goto(url)
  await q('#lab').waitFor()
  await page.evaluate(() => document.fonts.ready)
  const clip = await q('#scene').boundingBox()
  assert.ok(clip.y + clip.height <= height + 1, 'Scene must fit on first screen')
  const frame = name => page.screenshot({clip, path:name && 'target/' + width + '-' + name + '.png'})
  const arrival = await frame('arrival')
  await page.waitForTimeout(5000)
  const atFive = await frame('five')
  const delta = await changed(page, arrival, atFive)
  console.log(width + 'px, scene change after five seconds:', (100*delta).toFixed(1) + '%')
  assert.ok(delta > .04, 'Arrival must be visible')
  await page.waitForTimeout(850)
  assert.ok(await changed(page, atFive, await frame()) > .01, 'Motion must continue')
  assert.equal(await text('#summary'), 'R4 Unverified · CA Unverified')
  assert.equal(JSON.parse(await q('#json').inputValue()).id, 'A4-90217')
  assert.ok((await q('.artifact').getAttribute('href')).startsWith('https://venuitihealth.com/eprescribing/'))
  await click('#motion')
  await page.waitForTimeout(150)
  const frozen = await frame()
  await page.waitForTimeout(650)
  assert.equal(await changed(page, frozen, await frame()), 0)
  await sample('Patient', 'R4 Pass · CA Pass', 'Delivered')
  assert.equal(await text('#motion'), 'Play')
  await click('#motion')
  await sample('Group', 'R4 Pass · CA Fail', 'On hold')
  assert.ok(Math.abs((await q('#scene').boundingBox()).y - clip.y) < 1, 'Keep the scene still when switching')
  await page.waitForTimeout(1850)
  assert.ok(await q('#letter').evaluate(el => el.getBoundingClientRect().width > 15))
  await frame('hold')
  await sample('Patient', 'R4 Pass · CA Pass', 'Delivered')
  await page.waitForTimeout(2150)
  assert.ok(await q('#letter').evaluate(el => el.getBoundingClientRect().width < 1))
  await frame('delivered')
  await sample('Missing', 'R4 Fail · CA Fail', 'Stopped')
  await sample('Name', 'R4 Unverified · CA Unverified', 'Check chart')
  await click('#answers button:nth-child(2)')
  assert.match(await text('#feedback'), /Correct/)
  await click('#try')
  await click('#undo')
  await click('#heldout')
  assert.match(await text('#note'), /transfer sheet/)
  assert.equal(await text('#rule'), 'No change')
  assert.equal(await text('#expected'), 'Patient/creek')
  await click('#apply')
  assert.equal(await text('#reference'), 'Patient/creek')
  await click('#undo')
  await click('#next')
  assert.equal(await text('#suggest'), 'No change')
  assert.ok(await q('#apply').isHidden())
  await click('#original')
  await sample('Patient', 'R4 Pass · CA Pass', 'Delivered')
  await click('#paste')
  const record = JSON.parse(await q('#json').inputValue())
  const requests = []
  page.on('request', r => requests.push(r.url()))
  record.subject.type = 'http://hl7.org/fhir/StructureDefinition/Patient'
  await q('#json').fill(JSON.stringify(record))
  assert.equal(await text('#summary'), 'R4 Fail · CA Fail')
  assert.match(await text('#details'), /subject.type/)
  record.subject.type = 'Patient'
  await q('#json').fill(JSON.stringify(record))
  assert.equal(await text('#summary'), 'R4 Pass · CA Pass')
  await q('#json').fill('{')
  assert.match(await text('#error'), /valid JSON/)
  await click('#reset')
  assert.deepEqual(requests, [])
  await page.emulateMedia({reducedMotion:'reduce'})
  await sample('Group', 'R4 Pass · CA Fail', 'On hold')
  assert.ok(await q('#motion').isHidden())
  assert.equal(await q('#scene').evaluate(el => el.getAnimations({subtree:true}).length), 0)
  assert.deepEqual(errors, [])
  await page.close()
  console.log(width + 'px, controls, replay, local edits, pause and reduced motion passed')
}

const browser = await chromium.launch()
try {
  await Promise.all([exercise(browser,1440,900), exercise(browser,390,844)])
} finally {
  await browser.close()
}
