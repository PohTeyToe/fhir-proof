import {byContext, canApprove, mention, verifySet} from './context.mjs?v=2546ec8b4f5a'
import {animate} from './scene.mjs?v=1ff0f2ddb35c'

const el = id => document.getElementById(id)
export const short = ref => ref ? ref.slice(8,9).toUpperCase() + ref.slice(9) : 'Can’t tell'
const subject = s => s?.reference ?? s?.display ?? 'Missing'

export function counter(lab, apply, undo) {
  const sets = ['heldout','original']
  for (const key of sets) verifySet(lab[key])
  let set, index, row, revealed, writing = false
  let state = {}
  const slip = el('note')
  const answer = el('answers')
  const announce = message => { el('announcement').textContent = message }

  function route(delivered) {
    const crossing = el('crossing')
    const track = crossing.querySelector('.track')
    const progress = crossing.querySelector('.progress')
    if (crossing.dataset.arrived === String(delivered)) return
    const from = track.getBoundingClientRect().left
    for (const a of crossing.getAnimations({subtree:true})) a.cancel()
    crossing.dataset.arrived = String(delivered)
    const distance = from - track.getBoundingClientRect().left
    if (!distance) return
    const duration = delivered ? 850 : 450
    animate(track, ['translateX(' + distance + 'px)', 'translate(' + distance/2 + 'px,-19px)', 'translate(0)'],duration)
    animate(progress,delivered ? ['scaleX(0)','scaleX(1)'] : ['scaleX(1)','scaleX(0)'],duration)
  }

  // Only the caller holds the order. A pasted order never becomes a sample.
  function refresh() {
    const {record, sample, before} = state
    const current = subject(record?.subject)
    const original = before && subject(lab.samples[before.sample].record.subject)
    const ref = row.suggestion.reference
    const applied = before?.row === row
    const available = sample && canApprove(row)
    el('apply').hidden = !available
    el('undo').hidden = !before
    el('inspect').hidden = !before && !available
    el('another').hidden = available || !!before
    el('diff').hidden = !available && !applied
    el('diff').textContent = (original || current) + ' → ' + ref
    el('applied').textContent = applied ? 'Sample delivered. Both checks pass.' :
      before ? 'The sample still points to ' + current + '. Undo to try another correction.' :
      !sample ? 'Your JSON stays unchanged. Reset the editor to try a sample.' :
      ref && ref !== row.expected ? 'This differs from the key. No change allowed.' : ''
    route(applied && !writing && revealed)
  }

  function showAnswer(guess) {
    revealed = true
    refresh()
    const {suggestion, rule, expected} = row
    const ref = suggestion.reference
    el('invitation').hidden = true
    el('result').hidden = false
    el('feedback').textContent = guess === undefined ? 'Claude · Recorded answer' :
      (guess === expected ? 'You matched the key' : 'You chose ' + short(guess)) + ' · Recorded answer'
    el('decision').textContent = ref ? 'Claude picked ' + short(ref) + '.' : 'Claude left the chart alone.'
    el('reason').textContent = suggestion.reason.replace(/; (.)/g, (_, c) => '. ' + c.toUpperCase())
    el('rule').textContent = rule ?? 'No change'
    el('expected').textContent = expected ?? 'No change'
    for (const button of answer.children)
      button.setAttribute('aria-pressed',String((button.value || null) === guess))
    // Underline an editorial cue first. The gold mark is the ID from the saved answer.
    const cue = slip.querySelector('u')
    if (cue) {
      cue.className = 'read'
      animate(cue,[{backgroundSize:'0% 100%'},{backgroundSize:'100% 100%'}],340)
    }
    for (const mark of slip.querySelectorAll('mark')) {
      const chosen = mark.textContent === ref
      mark.dataset.chosen = String(chosen)
      if (chosen) animate(mark, [{backgroundSize:'0% 100%'}, {backgroundSize:'100% 100%'}], 400,{delay:cue ? 300 : 0})
    }
    animate(el('result'), [{opacity:0,transform:'translateY(6px)'},{opacity:1,transform:'none'}], 260,
      {delay:(cue ? 310 : 0) + (ref ? 220 : 0)})
    announce([el('feedback').textContent,el('decision').textContent,el('reason').textContent].join('. '))
  }

  function openNote(i) {
    index = (i + set.notes.length) % set.notes.length
    row = set.notes[index]
    revealed = false
    writing = false
    el('write').querySelector('span').textContent = 'Write a note'
    el('noteIndex').textContent = (index + 1) + ' / ' + set.notes.length
    for (const child of el('tickets').children) child.setAttribute('aria-pressed',String(+child.value === index))
    el('invitation').hidden = false
    el('compose').hidden = el('local').hidden = el('result').hidden = true
    slip.hidden = answer.hidden = false
    slip.replaceChildren()
    answer.replaceChildren()
    function addProse(text) {
      const cue = text.match(/confirmed the first one|entered in error|signed off on that correction|recipient line is torn off|is the parent|pickup contact|Neither has been confirmed|could be|Hold off|is the guardian|the intended recipient|was withdrawn|no way to tell them apart|will collect|No individual chart|family identifier/i)
      if (!cue) return slip.append(text)
      const underline = document.createElement('u')
      underline.textContent = cue[0]
      slip.append(text.slice(0,cue.index), underline, text.slice(cue.index + cue[0].length))
    }
    let end = 0
    for (const m of row.note.matchAll(mention)) {
      const mark = document.createElement('mark')
      mark.textContent = m[0]
      addProse(row.note.slice(end,m.index))
      slip.append(mark)
      end = m.index + m[0].length
    }
    addProse(row.note.slice(end))
    for (const ref of [...new Set(row.note.match(mention)), null]) {
      const button = document.createElement('button')
      button.textContent = short(ref)
      button.value = ref ?? ''
      button.onclick = () => showAnswer(ref)
      answer.append(button)
    }
    refresh()
    announce('Note ' + (index + 1) + '. ' + row.note)
  }

  function select(key) {
    set = lab[key]
    for (const id of sets) el(id).setAttribute('aria-pressed',String(id === key))
    const count = set.notes.length
    el('score').textContent = 'Exact matches · Claude ' + set.matched.model + '/' + count +
      ' · Context rule ' + set.matched.rule + '/' + count
    el('transcript').href = 'https://github.com/PohTeyToe/fhir-proof/blob/main/bench/' + set.transcript
    el('tickets').replaceChildren()
    set.notes.forEach((note,i) => {
      const b = document.createElement('button')
      const miss = note.expected !== note.rule
      b.value = i
      b.textContent = String(i+1).padStart(2,'0')
      b.dataset.miss = String(miss)
      b.setAttribute('aria-label', 'Note ' + (i+1) + (miss ? ', rule miss' : ', rule matched'))
      b.onclick = () => {
        openNote(i)
        showAnswer()
        el('clerk').scrollIntoView({block:'start'})
      }
      el('tickets').append(b)
    })
    // Open on the withdrawn chart the rule picked, after the Creek example above.
    const missed = set.notes.findIndex(row => row.rule !== row.expected && (key === 'original' || row.rule))
    openNote(missed < 0 ? 0 : missed)
  }

  for (const key of sets) el(key).onclick = () => select(key)
  el('reveal').onclick = () => showAnswer()
  el('prev').onclick = () => openNote(index-1)
  el('next').onclick = el('another').onclick = () => openNote(index+1)
  el('apply').onclick = () => {
    if (writing || !revealed || !state.sample || !canApprove(row)) return
    apply(row)
    announce(el('applied').textContent)
    el('undo').focus({preventScroll:true})
  }
  el('undo').onclick = () => {
    undo()
    announce('Restored ' + subject(state.record.subject))
  }
  el('write').onclick = () => {
    if (writing) return openNote(index)
    writing = true
    el('write').querySelector('span').textContent = 'Back to examples'
    slip.hidden = answer.hidden = el('result').hidden = el('invitation').hidden = true
    el('compose').hidden = el('local').hidden = false
    el('noteIndex').textContent = 'Your draft'
    route(false)
    el('own').focus()
  }
  el('adapt').onclick = () => {
    el('own').value = row.note
    el('own').oninput()
    el('own').focus()
  }
  el('own').oninput = () => {
    el('adapt').hidden = !!el('own').value
    const note = el('own').value
    const ref = byContext(note)
    el('localResult').textContent = !note.trim() ? '' : ref ? 'Rule pick · ' + ref :
      note.match(mention) ? 'Rule abstained · No change' : 'No chart ID found. Try Patient/fern.'
  }
  select('heldout')
  return next => { state = next; refresh() }
}
