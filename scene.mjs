const scene = document.getElementById('scene')
const motion = document.getElementById('motion')
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const labels = {review:'Check chart', blocked:'Stopped', hold:'On hold', delivered:'Delivered'}
let paused = false

function move(selector, frames, duration, options = {}) {
  const keyframes = frames.map(frame => typeof frame === 'string' ? {transform:frame} : frame)
  return scene.querySelector(selector).animate(keyframes, {
    duration, fill:'both', easing:'ease-in-out', ...options
  })
}

function loop(selector, frames, duration, delay = 0) {
  move(selector, frames, duration, {iterations:Infinity, direction:'alternate', delay})
}

function background() {
  loop('#clouds', ['translateX(-7%)','translateX(9%)'], 13400)
  loop('#flock', ['translate(-80%,40%) rotate(9deg)','translate(115%,-28%) rotate(-7deg)'], 8900)
  for (let i = 1; i <= 3; i++) {
    move('#smoke i:nth-child(' + i + ')', [
      {opacity:0, transform:'translate(0,0) scale(.4)'},
      {opacity:.9, transform:'translate(-42%,-95%) scale(.85)', offset:.28},
      {opacity:0, transform:'translate(-245%,-390%) scale(2.2)'}
    ], 3600, {iterations:Infinity, delay:-1200*i, easing:'linear'})
  }
}

function fly(stop, first) {
  const delivered = stop === 'delivered'
  const end = {review:6, blocked:0, hold:12, delivered:32}[stop]
  const rest = 'translateX(' + end + '%)'
  const start = first ? 'translate(-58%,126%) rotate(-28deg) scale(.46)' :
    getComputedStyle(document.getElementById('flight')).transform
  for (const a of scene.getAnimations({subtree:true})) a.cancel()
  scene.dataset.stop = stop
  document.getElementById('shopState').textContent = labels[stop]
  document.getElementById('flight').style.transform = rest
  if (reduced.matches || paused) return

  background()
  loop('#wing', ['rotate(8deg)','rotate(-58deg) scaleY(.54)'], 365)
  loop('#farWing', ['rotate(5deg)','rotate(-50deg) scaleY(.46)'], 365, -48)
  loop('#parcel', ['translate(-7%,6%) rotate(-5deg)','translate(9%,-8%) rotate(5deg)'], 1880, -930)
  const rise = first ? 'translate(0,-11%) rotate(-11deg)' : 'translate(20%,-10%) rotate(-7deg)'
  if (delivered) {
    // Dive to the door, let go of the slip, then pull up.
    move('#flight', [start, rise, 'translate(52%,15%) scale(.8) rotate(9deg)', rest], 2000)
    move('#letter', ['rotate(30deg)','rotate(-6deg)','translate(96%,102%) rotate(6deg) scale(.55)',
      'translate(99%,110%) scale(0)'], 940, {delay:530})
    move('#barrier', ['rotate(0deg)','rotate(80deg)','rotate(69deg)'], 760)
    move('#rays', [{opacity:0,transform:'scale(.35)'},{opacity:1,transform:'scale(1)'},
      {opacity:0,transform:'scale(1.35)'}], 650, {delay:1230})
  } else {
    // Brake before the crossing. A base failure turns back earlier.
    const brake = stop === 'blocked' ? 'translate(12%,7%)' : 'translate(32%,7%)'
    move('#flight', [start, rise, brake + ' rotate(7deg)', 'translate(-2%,0) rotate(-12deg)', rest],
      first ? 2450 : 1650)
    loop('#letter', ['rotate(-5deg)','rotate(41deg)'], 735)
    move('#barrier', ['rotate(68deg)','rotate(0deg)','rotate(11deg)','rotate(0deg)'], 730,
      {delay:first ? 670 : 200})
  }
  move('#shopState', ['scale(0) rotate(-22deg)','scale(1.14) rotate(6deg)','scale(1)'], 510,
    {delay:delivered ? 1210 : first ? 1110 : 560})
}

export function route(stop) {
  if (scene.dataset.stop !== stop) fly(stop, !scene.dataset.stop)
}

motion.onclick = () => {
  paused = !paused
  const running = scene.getAnimations({subtree:true})
  for (const a of running) {
    if (a.playState !== 'finished') paused ? a.pause() : a.play()
  }
  if (!paused && !running.length) fly(scene.dataset.stop, false)
  motion.classList.toggle('paused', paused)
  document.getElementById('playLabel').textContent = paused ? 'Play' : 'Pause'
}
motion.hidden = reduced.matches
reduced.onchange = () => {
  motion.hidden = reduced.matches
  if (scene.dataset.stop) fly(scene.dataset.stop, false)
}
