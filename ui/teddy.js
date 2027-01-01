'use strict';

// Teddy's body. This file draws him, moves him and shows his speech bubble.
// It never decides what to say or when: main.js does that and sends orders here.

const $ = id => document.getElementById(id);
const clamp = (n, low, high) => Math.max(low, Math.min(high, n));
const between = (low, high) => low + Math.random() * (high - low);
const calm = matchMedia('(prefers-reduced-motion: reduce)');   // Windows "Animation effects" turned off

const bubble = $('bubble');
const all = $('all');
let room = { bear: 140, left: 0, right: 0, top: 0 };           // his size, and how much of the window is off screen

/* ---------- Movement: each part is on a spring, pulled towards a target ---------- */

class Spring {
  constructor(rest, pull, friction, unit = 1) {      // unit: 1 for degrees, smaller for values that only go from 0 to 1
    this.x = this.target = rest;
    this.v = 0;
    this.pull = pull;
    this.friction = friction;
    this.unit = unit;
  }
  step(dt) {
    if (this.still) { this.x = this.target; this.v = 0; return; }
    this.v += (this.pull * (this.target - this.x) - this.friction * this.v) * dt;
    this.x += this.v * dt;
  }
  get still() { return Math.abs(this.target - this.x) < .12 * this.unit && Math.abs(this.v) < 1.2 * this.unit; }
}

const part = {
  armL: new Spring(26, 210, 16),
  armR: new Spring(-26, 210, 16),
  tilt: new Spring(0, 60, 11),
  nod: new Spring(0, 60, 11),
  earL: new Spring(0, 260, 11),
  earR: new Spring(0, 260, 11),
  height: new Spring(1, 270, 12, .02),
  sway: new Spring(0, 80, 6),
  lift: new Spring(0, 120, 13, .02),
  blush: new Spring(.75, 60, 13, .05),
  hop: new Spring(0, 300, 13),                 // little jumps
  shades: new Spring(0, 190, 17, .02),         // 1 when his sunglasses are pushed up on his forehead
};
const gaze = { x: new Spring(0, 170, 22), y: new Spring(0, 170, 22) };
const springs = [...Object.values(part), ...Object.values(gaze)];

const until = { wave: 0, talk: 0, happy: 0, grin: 0, stretch: 0, peek: 0 };
let asleep = false;
let asleepSince = 0;
let held = false;
let glance = 0;
let next = { glance: 3000, z: 0, heart: 0 };
let cursorMovedAt = 0;
let draggedAt = 0;
let petSide = 1;
let near = false;        // the mouse is close to him
let curious = 0;         // how far he tips his head towards it

// Work out where every part should be heading right now.
function act(now) {
  const waving = now < until.wave, happy = now < until.happy, stretching = now < until.stretch;

  if (now > next.glance) {
    next.glance = now + between(4000, 9000);
    glance = calm.matches ? 0 : between(-5, 5);
    if (!asleep && !calm.matches && Math.random() < .55) twitch(Math.random() < .5 ? 'earL' : 'earR', 150);
    if (!asleep && now - cursorMovedAt > 5000) {
      gaze.x.target = between(-3, 3);
      gaze.y.target = between(-1.5, 2);
    }
  }
  if (held && now - draggedAt > 70) part.sway.target = 0;

  const raised = held || stretching;
  const wiggle = happy && !calm.matches ? Math.sin(now / 130) : 0;
  part.armL.target = raised ? 150 : happy ? 164 : asleep ? 15 : 26;
  part.armR.target = raised ? -150 : happy ? -164 : waving ? -118 + (calm.matches ? 0 : 24 * Math.sin(now / 80)) : asleep ? -15 : -26;
  part.tilt.target = held || stretching ? 0 : asleep ? 9 : happy ? 5 * petSide + 4 * wiggle : waving ? 7 : near ? curious : glance;
  part.nod.target = asleep ? 8 : stretching ? -5 : 0;
  part.lift.target = held ? 1 : 0;
  part.shades.target = held || happy || now < Math.max(until.grin, until.peek) ? 1 : 0;
  part.blush.target = happy || now < until.grin ? 1 : .75;

  if (asleep && !held && now > next.z) {
    next.z = now + 1500;
    float('z', 3200, 202, 40, 24, -48);
  }
  if (happy && now > next.heart) {
    next.heart = now + 320;
    heart();
  }
}

// Only touch the drawing when something really changed: every change costs battery.
const drawn = new Map();
function set(id, name, value) {
  const key = `${id} ${name}`;
  if (drawn.get(key) === value) return;
  drawn.set(key, value);
  $(id).setAttribute(name, value);
}
const move = (id, value) => set(id, 'transform', value.replace(/-?\d+\.\d+/g, x => Math.round(x * 100) / 100));
const show = (id, on) => set(id, 'display', on ? 'inline' : 'none');

function draw(now) {
  const p = Object.fromEntries(Object.entries(part).map(([k, s]) => [k, s.x]));
  const breath = calm.matches ? 0 : Math.sin(now / (asleep ? 900 : 640));

  const hop = Math.max(0, p.hop);
  const kick = now < until.happy && !calm.matches ? 7 * Math.sin(now / 90) : 0;      // happy feet
  move('all', `translate(0 ${-hop}) rotate(${p.sway} 120 24) translate(120 239) scale(${2 - p.height} ${p.height}) translate(-120 -239)`);
  move('trunk', `translate(120 239) scale(${1 - .008 * breath} ${1 + .015 * breath}) translate(-120 -239)`);
  move('head', `translate(0 ${p.nod - 1.7 * breath}) rotate(${p.tilt} 120 152)`);
  move('bow', `translate(0 ${p.nod * .25 - 1.4 * breath}) rotate(${p.tilt * .35} 120 162)`);
  move('armL', `translate(76 ${171 - breath}) rotate(${p.armL})`);
  move('armR', `translate(164 ${171 - breath}) rotate(${p.armR})`);
  move('footL', `translate(${74 + 7 * p.lift} ${217 + 9 * p.lift}) rotate(${-14 + 8 * p.lift + p.sway * .5 + kick})`);
  move('footR', `translate(${166 - 7 * p.lift} ${217 + 9 * p.lift}) rotate(${14 - 8 * p.lift + p.sway * .5 - kick})`);
  move('earL', `rotate(${p.earL} 68 62)`);
  move('earR', `rotate(${p.earR} 172 62)`);
  move('glasses', `translate(0 ${-47 * p.shades}) rotate(${-4 * (1 - p.shades)} 120 98)`);
  move('glint', `translate(${gaze.x.x * 1.6} ${gaze.y.x})`);      // the reflection follows the mouse
  set('blush', 'opacity', clamp(p.blush, 0, 1).toFixed(2));
  set('shade', 'opacity', clamp(1 - .75 * p.lift - hop / 40, 0, 1).toFixed(2));
  set('palmL', 'opacity', clamp((Math.abs(p.armL) - 70) / 40, 0, 1).toFixed(2));
  set('palmR', 'opacity', clamp((Math.abs(p.armR) - 70) / 40, 0, 1).toFixed(2));

  const happy = now < Math.max(until.happy, until.grin) && !held;
  show('eyesHappy', happy);
  show('eyesOpen', !happy);
  const wide = 1 + .14 * p.lift;
  move('eyesOpen', `translate(${gaze.x.x} ${gaze.y.x}) translate(120 106) scale(1 ${wide}) translate(-120 -106)`);

  const talking = now < until.talk;
  show('mouthOpen', talking || held);
  show('mouthSmile', !(talking || held));
  const gape = held ? .85 : .3 + .7 * Math.abs(Math.sin(now / 95));
  move('mouthOpen', `translate(0 134) scale(1 ${gape}) translate(0 -134)`);

  for (const f of floats) {
    const t = (now - f.born) / f.life;
    if (t >= 1) { f.node.remove(); floats.delete(f); continue; }
    const drift = Math.sin(t * 6 + f.phase) * 5;
    f.node.setAttribute('transform', `translate(${f.x + f.dx * t + drift} ${f.y + f.dy * t}) scale(${.75 + .55 * t})`);
    f.node.setAttribute('opacity', Math.min(1, t * 6, (1 - t) * 2.5));
  }
}

/* ---------- Frames: smooth when he moves, few when he is still, because he runs all day on battery ---------- */

const STEP = 1 / 120;
let last = performance.now();
let timer = 0;
let resting = false;      // deep asleep: he stops moving, which costs nothing, until something wakes him

function frame(now) {
  timer = 0;
  const dt = Math.min(.12, (now - last) / 1000);
  last = now;
  act(now);
  for (let t = dt; t > 0; t -= STEP) for (const s of springs) s.step(Math.min(STEP, t));
  draw(now);

  const { armL, armR, height, sway, lift, hop, shades } = part;
  const big = held || now < Math.max(until.wave, until.talk, until.stretch, until.peek) || [...floats].some(f => f.kind === 'heart')
    || [armL, armR, height, sway, lift, hop, shades].some(s => !s.still);
  const small = now < Math.max(until.happy, until.grin) || Object.values(part).some(s => !s.still);
  const looking = !gaze.x.still || !gaze.y.still;
  resting = asleep && !big && !small && now - asleepSince > 180_000;
  // 18 ms plus the wait for the screen is about 40 frames a second: smooth, at a third of the work of 120.
  if (big || !resting) timer = setTimeout(() => requestAnimationFrame(frame), big ? 18 : small ? 45 : looking ? 80 : 190);
}

function hurry() {
  if (!timer && !resting) return;      // the next frame is already on its way
  clearTimeout(timer);
  timer = 0;
  resting = false;
  requestAnimationFrame(frame);
}

/* ---------- Small touches: hearts, sleepy z's, ear twitches ---------- */

const floats = new Set();
const HEART = 'M0 4C-5 -5 -14 0 -11 7C-9 12 -3 15 0 19C3 15 9 12 11 7C14 0 5 -5 0 4Z';
const Z = 'M-9 -10H9L-9 10H9';
const SHAPES = {       // each has a white edge, so it shows up on any background
  heart: [{ d: HEART, fill: '#EF5B6C', stroke: '#fff', 'stroke-width': 2 }],
  z: [{ d: Z, fill: 'none', stroke: '#fff', 'stroke-width': 11 }, { d: Z, fill: 'none', stroke: '#5B6BC9', 'stroke-width': 5 }],
};
const svg = (tag, attributes) => {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attributes)) node.setAttribute(k, v);
  return node;
};

function float(kind, life, x, y, dx, dy) {
  const node = svg('g', { opacity: 0, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
  node.append(...SHAPES[kind].map(shape => svg('path', shape)));
  $('extras').append(node);
  floats.add({ node, kind, life, x, y, dx, dy, born: performance.now(), phase: Math.random() * 6 });
}

const heart = () => float('heart', 1200, between(70, 170), between(28, 50), between(-14, 14), between(-52, -34));

function twitch(ear, speed) {
  part[ear].v += ear === 'earL' ? -speed : speed;
}

/* ---------- Touch: click, stroke, drag, right-click ---------- */

let cursor = { x: -1, y: -1 };
let touching = false;
let press = null;
let stroked = 0;
let strokedAt = 0;

// Only Teddy and his bubble catch the mouse. Everywhere else, clicks go to the app behind him.
function feel() {
  const inside = cursor.x >= 0 && cursor.y >= 0 && cursor.x < innerWidth && cursor.y < innerHeight;
  const on = !!press || inside && !!document.elementFromPoint(cursor.x, cursor.y)?.closest('.hit');
  if (on !== touching) teddy.send('touching', touching = on);
}

function look() {
  const dx = cursor.x - innerWidth / 2;
  const dy = cursor.y - (innerHeight - room.bear * .59);
  const far = Math.hypot(dx, dy) || 1;
  near = far < room.bear * .95;
  curious = clamp(dx / room.bear * 14, -8, 8);
  const reach = Math.min(1, far / 140);
  gaze.x.target = dx / far * 4 * reach;
  gaze.y.target = dy / far * 3.4 * reach;
}

all.addEventListener('pointerdown', e => {
  if (e.button !== 0) return;
  all.setPointerCapture(e.pointerId);
  press = { x: e.screenX, y: e.screenY, lastX: e.screenX, lastAt: e.timeStamp, moved: false };
  teddy.send('grab');
});

all.addEventListener('pointermove', e => {
  if (!press) return stroke(e);
  if (!press.moved) {
    if (Math.hypot(e.screenX - press.x, e.screenY - press.y) < 5) return;
    press.moved = held = true;
    document.body.classList.add('held');
    hurry();
  }
  const speed = (e.screenX - press.lastX) / Math.max(1, e.timeStamp - press.lastAt);
  press.lastX = e.screenX;
  press.lastAt = e.timeStamp;
  draggedAt = performance.now();
  part.sway.target = clamp(speed * 16, -26, 26);
  teddy.send('drag');
});

function letGo() {
  if (!press) return;
  const { moved } = press;
  press = null;
  held = false;
  document.body.classList.remove('held');
  part.sway.target = 0;
  if (moved && !calm.matches) part.height.v = -3;
  teddy.send('drop', moved);
  if (!moved) poke();
  hurry();
  feel();
}
all.addEventListener('pointerup', letGo);
all.addEventListener('lostpointercapture', letGo);

function poke() {
  if (!calm.matches) { part.height.v = -2.6; part.hop.v = 430; }
  until.grin = performance.now() + 1100;
  twitch('earL', 200);
  twitch('earR', 200);
  for (let i = 0; i < 3; i++) setTimeout(heart, i * 130);
  teddy.send('poke');
}

function stroke(e) {
  if (asleep || !e.target.closest('#head')) return;
  if (e.timeStamp - strokedAt > 450) stroked = 0;
  strokedAt = e.timeStamp;
  stroked += Math.hypot(e.movementX, e.movementY);
  if (stroked < 230) return;
  petSide = e.clientX < innerWidth / 2 ? -1 : 1;
  if (performance.now() > until.happy) teddy.send('petted');
  until.happy = performance.now() + 1300;
  hurry();
}

addEventListener('contextmenu', e => {
  e.preventDefault();
  if (e.target.closest('.hit')) teddy.send('menu');
});

/* ---------- Speech bubble ---------- */

let hushTimer = 0;

function placeBubble() {
  const w = bubble.offsetWidth, h = bubble.offsetHeight;
  const left = clamp((innerWidth - w) / 2, room.left + 6, innerWidth - room.right - 6 - w);
  const above = innerHeight - room.bear * .965 - 9 - h;
  const low = above < room.top + 4;
  bubble.classList.toggle('low', low);
  bubble.style.left = `${left}px`;
  bubble.style.top = `${low ? innerHeight - h - 6 : above}px`;
  bubble.style.setProperty('--tail', `${clamp(innerWidth / 2 - left, 20, w - 20)}px`);
}

function hush() {
  clearTimeout(hushTimer);
  chime(false);
  bubble.classList.remove('open');
  setTimeout(feel, 200);
}

function talk(letters) {
  until.talk = performance.now() + Math.min(2300, 500 + letters * 28);
  hurry();
}

// lasts: the bubble stays until you press one of its buttons
function say(text, { wave = false, lasts = false } = {}) {
  $('words').textContent = text;
  $('alarm').hidden = !lasts;
  placeBubble();
  bubble.classList.add('open');
  clearTimeout(hushTimer);
  if (!lasts) hushTimer = setTimeout(hush, Math.max(4500, 2000 + text.length * 65));
  talk(text.length);
  if (wave) until.wave = performance.now() + 2600;
  hurry();
  feel();
}
teddy.on('say', ({ text, wave }) => say(text, { wave }));

bubble.addEventListener('click', () => { if ($('alarm').hidden) hush(); });

/* ---------- Alarms ---------- */

let sound = null;

// Three soft notes, over and over. They start quietly, get louder, and stop by themselves after five minutes.
function chime(on) {
  sound?.close();
  sound = on ? new AudioContext() : null;
  if (!on) return;
  const rate = sound.sampleRate;
  const tune = sound.createBuffer(1, 2.6 * rate, rate);
  const wave = tune.getChannelData(0);
  for (const [i, note] of [659.3, 784, 1046.5].entries()) {
    const start = Math.round(i * .22 * rate);
    for (let n = start; n < wave.length; n++) {
      const t = (n - start) / rate;
      wave[n] += .3 * Math.min(1, t * 200) * Math.exp(-4 * t) * (Math.sin(2 * Math.PI * note * t) + .25 * Math.sin(4 * Math.PI * note * t));
    }
  }
  const loudness = sound.createGain();
  loudness.gain.setValueAtTime(.15, 0);
  loudness.gain.linearRampToValueAtTime(1, 40);
  const bell = sound.createBufferSource();
  bell.buffer = tune;
  bell.loop = true;
  bell.connect(loudness).connect(sound.destination);
  bell.start();
  bell.stop(300);
}

// An alarm, or something else that stays until you press a button. buttons: what is on them, one or two. loud: he rings.
teddy.on('ring', ({ text, buttons: [first, second = ''], loud = false }) => {
  $('stop').textContent = first;
  $('later').textContent = second;
  $('later').hidden = !second;
  say(text, { wave: true, lasts: true });
  chime(loud);
});
$('stop').addEventListener('click', () => teddy.send('alarm', false));
$('later').addEventListener('click', () => teddy.send('alarm', true));

/* ---------- Orders from main.js ---------- */

teddy.on('hush', hush);
teddy.on('talk', talk);      // he answered in the chat window
teddy.on('peek', () => { until.peek = performance.now() + 1600; hurry(); });      // he is looking at your screen

teddy.on('asleep', on => {
  if (asleep && !on) until.stretch = performance.now() + 900;
  asleep = on;
  asleepSince = performance.now();
  next.z = asleepSince + 1200;
  hurry();
});

teddy.on('layout', data => {
  room = data;
  document.documentElement.style.setProperty('--bear', `${room.bear}px`);
  placeBubble();
  feel();
});

teddy.on('cursor', point => {
  cursor = point;
  cursorMovedAt = performance.now();
  feel();
  if (!asleep) look();      // the next frame picks this up
});

requestAnimationFrame(frame);
teddy.send('ready');
