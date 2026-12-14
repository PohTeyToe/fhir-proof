const scene = document.getElementById('scene')
const motion = document.getElementById('motion')
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const labels = {review:'Awaiting approval', blocked:'ID blocked', hold:'Wrong chart', delivered:'Delivered'}
let paused = false

export function animate(element, frames, duration, options = {}) {
  if (reduced.matches || paused) return
  const keyframes = frames.map(frame => typeof frame === 'string' ? {transform:frame} : frame)
  return element.animate(keyframes, {duration, easing:'ease-in-out', fill:'backwards', ...options})
}

function controls(label) {
  motion.dataset.action = label
  document.getElementById('playLabel').textContent = label
}

function fly(stop, replay = false) {
  const flight = document.getElementById('flight')
  const previous = scene.dataset.stop
  const arrival = !previous || replay
  const start = arrival ? 'translate(-58%,126%) rotate(-28deg) scale(.46)' :
    getComputedStyle(flight).transform
  const gate = arrival ? 'rotate(66deg)' : getComputedStyle(document.getElementById('barrier')).transform
  for (const a of scene.getAnimations({subtree:true})) a.cancel()
  scene.dataset.stop = stop
  document.getElementById('shopState').textContent = labels[stop]
  const end = {review:6, blocked:-7, hold:0, delivered:32}[stop]
  const rest = 'translateX(' + end + '%)'
  flight.style.transform = rest
  if (reduced.matches || paused) return

  controls('Pause')
  const move = (selector, ...args) => animate(scene.querySelector(selector), ...args)
  const delivered = stop === 'delivered'
  const approach = arrival && stop === 'review'
  const duration = approach ? 3800 : arrival ? 2320 : delivered ? 1550 : 1140
  let path
  if (approach) {
    path = [
      'translate(-16%,-53%) rotate(14deg) scale(.38)',
      'translate(-4%,-6%) rotate(15deg) scale(.73)',
      'translate(12%,9%) rotate(-7deg)',
      'translate(6%,-3%) rotate(-3deg)',
      rest
    ]
    move('#sign', ['translateY(350%) rotate(9deg)', 'translateY(-18%) rotate(-8deg)',
      'translateY(5%) rotate(-2deg)', 'rotate(-4deg)'], 1280, {delay:1880})
  } else if (delivered) {
    path = [start, 'translate(18%,-9%) rotate(-7deg)', 'translate(52%,15%) scale(.8) rotate(9deg)', rest]
  } else {
    path = [start, arrival ? 'translate(1%,-11%) rotate(-11deg)' : 'translate(13%,-6%) rotate(-6deg)',
      'translate(' + (end + 10) + '%,5%) rotate(6deg)', rest]
  }
  const trip = animate(flight, path, duration)
  trip.onfinish = () => { if (!paused) controls('Replay') }
  const flaps = approach ? 6 : arrival ? 4 : 2
  for (const wing of ['#wing', '#farWing']) {
    move(wing, ['rotate(0)', 'rotate(-54deg) scaleY(.5)', 'rotate(0)'],
      duration / flaps, {iterations:flaps})
  }
  if (delivered) {
    move('#barrier', [replay ? 'rotate(0deg)' : gate, 'rotate(69deg)'], 610)
    move('#letter', ['rotate(20deg)', 'rotate(-6deg)', 'translate(96%,102%) scale(.55)',
      'translate(99%,110%) scale(0)'], duration * .44, {delay:duration * .33})
  } else if (arrival || previous === 'delivered') {
    move('#barrier', [gate, 'rotate(0deg)'], 620, {delay:approach ? 1450 : arrival ? 460 : 0})
  }
}

export function route(stop) {
  if (scene.dataset.stop !== stop) fly(stop)
}

motion.onclick = () => {
  if (motion.dataset.action === 'Replay') return fly(scene.dataset.stop, true)
  paused = !paused
  const running = scene.getAnimations({subtree:true})
  for (const a of running) paused ? a.pause() : a.play()
  if (!paused && !running.length) fly(scene.dataset.stop, true)
  controls(paused ? 'Play' : 'Pause')
}
motion.hidden = reduced.matches
reduced.onchange = () => {
  paused = false
  motion.hidden = reduced.matches
  if (reduced.matches) document.getAnimations().forEach(a => a.cancel())
  controls('Replay')
}
