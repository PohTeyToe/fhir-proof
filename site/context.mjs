// Same vocabulary and selection order as Corrections.byContext in Java.
// This is the competing rule. It never authorizes an edit.
export const mention = /\bPatient\/[A-Za-z0-9-]+\b/g
const uncertain = /\b(wait|waiting|pending|unclear|unsure|unconfirmed|unassigned|possibly|maybe|could be|might be|neither|not confirmed|do not assign|on hold|hold off)\b|\?/i
const rejectBefore = /\b(not|never|remove|ignore|exclude|wrong chart|instead of|contact|parent|guardian)[: ,]*$/i
const rejectAfter = /^[, :]*(?:(?:is|was|will|as) )?(?:the |a )?(?:wrong|withdrawn|cancelled|contact|parent|guardian|caregiver|pick[ -]?up|collect|in error|incorrect)\b/i
const chooseBefore = /\b(keep|use|assign|for|to|confirmed|recipient|subject|correct chart|patient)[: ,]*$/i
const chooseAfter = /^[, :]*(?:(?:is|was) )?(?:the )?(?:intended |correct )?(recipient|patient|subject|chart|confirmed)\b/i

export function byContext(note) {
  if (uncertain.test(note)) return null
  const eligible = new Set(), named = new Set()
  for (const match of note.matchAll(mention)) {
    const ref = match[0]
    const before = note.slice(0, match.index)
    const after = note.slice(match.index + ref.length)
    if (rejectBefore.test(before) || rejectAfter.test(after)) continue
    eligible.add(ref)
    if (chooseBefore.test(before) || chooseAfter.test(after)) named.add(ref)
  }
  const candidates = named.size ? named : eligible
  return candidates.size === 1 ? [...candidates][0] : null
}

export const inNote = (note, ref) => new Set(note.match(mention)).has(ref)

export function canApprove(row) {
  const ref = row.suggestion.reference
  return !!ref && ref === row.expected && inNote(row.note, ref)
}

export function verifySet({notes, matched}) {
  let model = 0, rule = 0
  for (const row of notes) {
    for (const ref of [row.suggestion.reference, row.expected]) {
      if (ref !== null && !inNote(row.note, ref)) throw Error('Missing chart in note')
    }
    if (byContext(row.note) !== row.rule) throw Error('Context rule mismatch')
    if (row.rule === row.expected) rule++
    if (row.suggestion.reference === row.expected) model++
  }
  if (!notes.length || model !== matched.model || rule !== matched.rule) throw Error('Score mismatch')
}
