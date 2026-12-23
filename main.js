'use strict';

// Teddy's brain: the window he lives in, and when he talks, naps and reminds.
//
// Private by design:
//  - His windows can't use the internet: web requests are blocked below.
//  - The one exception is the chat, which you open yourself. What you type there goes to Claude (see claude.js).
//  - Settings and reminders are saved in %APPDATA%\Teddy, which OneDrive doesn't copy.
//  - Window titles are only compared with the words in lines.txt. They are never saved.

const { app, BaseWindow, BrowserWindow, Menu, Tray, desktopCapturer, globalShortcut, ipcMain,
  powerMonitor, screen, session } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { startChat } = require('./claude');

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

const HOTKEY = 'Control+Alt+T';
const LINES_FILE = path.join(__dirname, 'lines.txt');
const PERSONALITY_FILE = path.join(__dirname, 'personality.txt');
const ICON = path.join(__dirname, 'assets', 'teddy.ico');

// A multiple of 4, so it stays whole pixels when Windows scales the screen to 125% or 150%.
const HEIGHT = 100;                                      // his height
const SHAPE = .96;                                       // his width compared with his height
const WINDOW_WIDTH = 272;                                // room for the speech bubble
const BUBBLE_ROOM = 176;

const clamp = (n, low, high) => Math.max(low, Math.min(high, n));
const pick = list => list[Math.floor(Math.random() * list.length)];

// If something goes wrong, note it in %APPDATA%\Teddy\errors.log instead of showing a scary pop-up.
let lastError = '';
function logError(error) {
  if (error.message === lastError) return;
  lastError = error.message;
  fs.appendFileSync(path.join(app.getPath('userData'), 'errors.log'), `${new Date().toLocaleString()}  ${error.stack}\n\n`);
}
process.on('uncaughtException', logError);

/* ---------- Settings ---------- */

const DEFAULTS = {
  x: null, y: null,           // where his feet are
  onTaskbar: true,            // he keeps sitting on the taskbar if it moves
  reactToApps: true,
  breakReminders: true,
  hideWhenSharing: true,
  napAfterMinutes: 4,
  breakAfterMinutes: 60,
  reminders: [],              // { id, text, at }
};
let settings;
let firstRun = false;
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');

function loadSettings() {
  try {
    settings = { ...DEFAULTS, ...JSON.parse(fs.readFileSync(settingsFile(), 'utf8')) };
  } catch (error) {
    firstRun = error.code === 'ENOENT';
    settings = { ...DEFAULTS, reminders: [] };
  }
}

function saveSettings() {
  const file = settingsFile();
  fs.writeFileSync(`${file}.new`, JSON.stringify(settings, null, 2));
  fs.renameSync(`${file}.new`, file);      // swap in one step, so a crash can't leave half a file
}

/* ---------- lines.txt: everything he can say ---------- */

let lines = { changed: 0, say: new Map(), when: [], quiet: [] };
const lastSaid = new Map();

function readLines() {
  let changed;
  try { changed = fs.statSync(LINES_FILE).mtimeMs; } catch { return lines; }
  if (changed === lines.changed) return lines;

  const next = { changed, say: new Map(), when: [], quiet: [] };
  const words = text => text.split(',').map(w => w.trim().toLowerCase()).filter(Boolean);
  let section = null;
  for (const raw of fs.readFileSync(LINES_FILE, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const title = line.match(/^\[(.+)\]$/)?.[1].trim().toLowerCase();
    if (!title) { if (section) next.say.get(section).push(line); continue; }
    section = title;
    if (!next.say.has(title)) next.say.set(title, []);
    if (title.startsWith('when:')) next.when.push({ section: title, words: words(title.slice(5)) });
    if (title.startsWith('quiet when:')) next.quiet.push(...words(title.slice(11)));
  }
  return lines = next;
}

function lineFrom(section) {
  const { say } = readLines();
  const choices = say.get(section) ?? [];
  const fresh = choices.filter(line => line !== lastSaid.get(section));   // never the same line twice in a row
  const line = pick(fresh.length ? fresh : choices);
  if (!line) return null;
  lastSaid.set(section, line);
  return withName(line);
}

function withName(line) {
  const name = readLines().say.get('my name')?.[0];
  return name ? line.replaceAll('{name}', name) : line.replace(/,? ?\{name\}/g, '');
}

/* ---------- His window ---------- */

let win, panel, chat, tray;
let nap = { on: false, chosen: false };      // chosen: you told him to nap, so he waits for you to wake him
let hidden = false;
let menuOpen = false;
let grabbed = null;
let hotkeyWorks = false;

const send = (name, data) => { if (win && !win.isDestroyed()) win.webContents.send(name, data); };

const PAGE = { preload: path.join(__dirname, 'preload.js'), spellcheck: false };
const FLOATING = { frame: false, transparent: true, hasShadow: false, thickFrame: false, resizable: false,
  maximizable: false, minimizable: false, fullscreenable: false, skipTaskbar: true, alwaysOnTop: true, show: false };

function windowBounds() {
  const height = HEIGHT + BUBBLE_ROOM;
  return { x: Math.round(settings.x - WINDOW_WIDTH / 2), y: Math.round(settings.y - height), width: WINDOW_WIDTH, height };
}

function screenUnderHim() {
  return screen.getDisplayNearestPoint({ x: Math.round(settings.x), y: Math.round(settings.y - HEIGHT / 2) });
}

// Put him where the settings say, but never off the screen.
function place() {
  const height = HEIGHT, half = height * SHAPE / 2;
  if (settings.x === null) {
    const { workArea } = screen.getPrimaryDisplay();
    settings.x = workArea.x + workArea.width - 110;
    settings.y = workArea.y + workArea.height;
  }
  const { bounds: area, workArea } = screenUnderHim();
  if (settings.onTaskbar) settings.y = workArea.y + workArea.height;
  settings.x = clamp(settings.x, area.x + half, area.x + area.width - half);
  settings.y = clamp(settings.y, area.y + height, area.y + area.height);

  const box = windowBounds();
  win.setBounds(box);
  send('layout', {
    bear: height,
    left: Math.max(0, area.x - box.x),
    right: Math.max(0, box.x + box.width - area.x - area.width),
    top: Math.max(0, area.y - box.y),
  });
  lastCursor = null;
}

function createTeddy() {
  win = new BrowserWindow({ ...FLOATING, width: WINDOW_WIDTH, height: 300, title: 'Teddy', icon: ICON,
    type: 'toolbar', focusable: false, webPreferences: PAGE });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setIgnoreMouseEvents(true);
  win.setContentProtection(settings.hideWhenSharing);
  win.webContents.on('will-navigate', event => event.preventDefault());   // e.g. a file dropped on him
  win.webContents.on('render-process-gone', () => setTimeout(() => win.reload(), 3 * SECOND));
  win.loadFile(path.join(__dirname, 'ui', 'index.html'));
}

function setHidden(value) {
  hidden = value;
  if (hidden) return win.hide();
  win.showInactive();
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setContentProtection(settings.hideWhenSharing);
  place();
}

function setNap(on, chosen = false) {
  nap = { on, chosen };
  if (on) send('hush');
  send('asleep', on);
}

/* ---------- The mouse: his eyes follow it, and only he (not the space around him) can be clicked ---------- */

let lastCursor = null;

function followCursor() {
  let wait = hidden ? 600 : 130;
  if (!hidden && !grabbed) {
    const point = screen.getCursorScreenPoint();
    const box = windowBounds();
    const x = point.x - box.x, y = point.y - box.y;
    const near = x > -60 && y > -60 && x < box.width + 60 && y < box.height + 60;
    if (point.x !== lastCursor?.x || point.y !== lastCursor?.y) {
      lastCursor = point;
      if (near || !nap.on) send('cursor', { x, y });
    }
    if (near) wait = 45;      // look more often when the mouse is close enough to touch him
  }
  setTimeout(followCursor, wait);
}

const from = handler => (event, data) => { if (event.sender === win?.webContents) handler(data); };

ipcMain.on('touching', from(on => win.setIgnoreMouseEvents(!on)));

ipcMain.on('grab', from(() => {
  const point = screen.getCursorScreenPoint();
  grabbed = { x: settings.x - point.x, y: settings.y - point.y };
}));

ipcMain.on('drag', from(() => {
  if (!grabbed) return;
  const point = screen.getCursorScreenPoint();
  settings.x = point.x + grabbed.x;
  settings.y = point.y + grabbed.y;
  win.setBounds(windowBounds());
}));

ipcMain.on('drop', from(moved => {
  grabbed = null;
  if (!moved) return;
  const { workArea } = screenUnderHim();
  settings.onTaskbar = Math.abs(settings.y - workArea.y - workArea.height) < 14;
  place();
  saveSettings();
  if (nap.on) setNap(false);
  say('moved', { asked: true, every: 2 * MINUTE });
}));

/* ---------- Talking ---------- */

const GAP = 4 * MINUTE;            // the least time between things he says without being asked
let lastSpoke = 0;
let reminding = null;              // the reminder waiting for an answer
const lastTime = new Map();

// Say a line from lines.txt.
// asked: you did something to him, so he may answer even if he spoke a moment ago.
// every: the least time before the same section may come up again.
function say(section, { asked = false, wave = false, every = 0 } = {}) {
  const now = Date.now();
  if (hidden || nap.on || reminding) return false;
  if (!asked && now - lastSpoke < GAP) return false;
  if (now - (lastTime.get(section) ?? 0) < every) return false;
  const text = lineFrom(section);
  if (!text) return false;
  lastTime.set(section, now);
  speak(text, { wave });
  return true;
}

function speak(text, extra = {}) {
  lastSpoke = Date.now();
  if (!menuOpen) win.moveTop();
  send('say', { text, ...extra });
}

function greet() {
  const hour = new Date().getHours();
  const part = hour < 5 ? 'night' : hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : hour < 21 ? 'evening' : 'night';
  say(part, { asked: true, wave: true });
}

ipcMain.on('poke', from(() => {
  if (nap.on) return setNap(false);
  say('clicked', { asked: true });
}));
ipcMain.on('petted', from(() => say('petted', { asked: true, every: 25 * SECOND })));

/* ---------- Reminders ---------- */

const clockTime = at => new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const isToday = at => new Date(at).toDateString() === new Date().toDateString();
const niceTime = at => `${isToday(at) ? '' : 'tomorrow '}at ${clockTime(at)}`;

function checkReminders(now) {
  if (reminding || now - lastSpoke < 5 * SECOND) return;
  const due = settings.reminders.find(r => r.at <= now);
  if (!due) return;
  if (hidden) setHidden(false);
  if (nap.on) setNap(false);
  reminding = due.id;
  speak(lineFrom('reminder')?.replace('{what}', () => due.text) ?? due.text, { wave: true, id: due.id, choices: [['Done', 'done'], ['In 10 min', 'later']] });
}

ipcMain.on('choice', from(({ id, action }) => {
  const reminder = settings.reminders.find(r => r.id === id);
  if (reminder && action === 'later') reminder.at = Date.now() + 10 * MINUTE;
  else settings.reminders = settings.reminders.filter(r => r.id !== id);
  reminding = null;
  saveSettings();
}));

// A small window next to him that you can type in.
function openWindow(page, title, box) {
  const { workArea } = screenUnderHim();
  const opened = new BrowserWindow({ ...FLOATING, ...box, title, icon: ICON, webPreferences: PAGE,
    x: Math.round(clamp(box.x, workArea.x, workArea.x + workArea.width - box.width)),
    y: Math.round(clamp(box.y, workArea.y, workArea.y + workArea.height - box.height)) });
  opened.setAlwaysOnTop(true, 'screen-saver');
  opened.setContentProtection(settings.hideWhenSharing);
  opened.webContents.on('will-navigate', event => event.preventDefault());
  opened.once('ready-to-show', () => opened.show());
  opened.loadFile(path.join(__dirname, 'ui', page));
  return opened;
}

function openReminderForm() {
  if (panel) return panel.focus();
  const size = { width: 312, height: 264 };
  const x = settings.x - size.width / 2, y = settings.y - HEIGHT - size.height;
  panel = openWindow('reminder.html', 'Remind me', { ...size, x, y });
  panel.on('closed', () => { panel = null; });
}

ipcMain.on('reminder', (event, { text, at } = {}) => {
  if (event.sender !== panel?.webContents) return;
  if (typeof text !== 'string' || !text.trim() || !Number.isFinite(at)) return;
  panel.close();
  settings.reminders.push({ id: `${Date.now()}`, text: text.trim().slice(0, 90), at });
  settings.reminders.sort((a, b) => a.at - b.at);
  saveSettings();
  if (nap.on) setNap(false);
  const answer = lineFrom('reminder set')?.replace('{when}', niceTime(at));
  if (answer && !reminding) speak(answer);
});

/* ---------- Chatting with Claude ---------- */

function openChat() {
  if (chat) return chat.window.focus();
  if (hidden) setHidden(false);
  if (nap.on) setNap(false);
  const size = { width: 330, height: 420 };
  const beside = HEIGHT * SHAPE / 2 + 12;
  const fitsLeft = settings.x - beside - size.width >= screenUnderHim().workArea.x;
  const window = openWindow('chat.html', 'Chat with Teddy', { ...size,
    x: fitsLeft ? settings.x - beside - size.width : settings.x + beside, y: settings.y - size.height });
  const show = (text, trouble) => {
    if (!window.isDestroyed()) window.webContents.send('reply', { text, trouble });
    if (!trouble) send('talk', text.length);
  };
  const now = new Date().toLocaleString([], { dateStyle: 'full', timeStyle: 'short' });
  chat = { window, claude: null };
  chat.claude = startChat({
    personality: `${withName(fs.readFileSync(PERSONALITY_FILE, 'utf8'))}\nThis chat was opened on ${now}.`,
    folder: app.getPath('userData'),
    onReply: text => show(text, false),
    onTrouble: text => show(text, true),
  });
  window.on('closed', () => { chat.claude.close(); chat = null; });
}

ipcMain.on('chat', (event, text) => {
  if (event.sender === chat?.window.webContents && typeof text === 'string' && text.trim()) chat.claude.ask(text.trim().slice(0, 2000));
});

/* ---------- Speaking up by himself ---------- */

let workingFor = 0;                          // time since your last break
let nextChat = Date.now() + 20 * MINUTE;
let front = { title: '', section: null, since: 0 };
let nextLook = 0;
let lookWait = 0;

async function frontWindowTitle() {
  // Asks Windows for the list of open windows, front one first. A size of 0 means no pictures are taken.
  const windows = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 0, height: 0 } });
  const mine = [win, panel, chat?.window].filter(Boolean).map(w => w.getMediaSourceId());
  return windows.find(w => !mine.includes(w.id))?.name.toLowerCase() ?? '';
}

// Every few seconds: is there something worth saying? First he looks at the title of the window
// in front, to comment on it and to stay quiet during calls. He only looks when he is allowed to
// talk, and less often while nothing changes, because looking costs battery.
async function speakUp() {
  const now = Date.now();
  if (hidden || nap.on || reminding || chat || now - lastSpoke < GAP || now < nextLook) return;

  if (settings.reactToApps) {
    const title = await frontWindowTitle();
    const { when, quiet } = readLines();
    lookWait = title === front.title ? Math.min(lookWait * 2, 20 * SECOND) : 5 * SECOND;
    nextLook = now + lookWait;
    const section = when.find(w => w.words.some(word => title.includes(word)))?.section ?? null;
    front = { title, section, since: section === front.section ? front.since : now };
    if (quiet.some(word => title.includes(word))) return;
  }

  if (settings.breakReminders && workingFor >= settings.breakAfterMinutes * MINUTE && say('break')) {
    workingFor = 0;
  } else if (settings.reactToApps && front.section && now - front.since >= 5 * SECOND) {
    say(front.section, { every: 45 * MINUTE });      // the wait means flicking through tabs doesn't set him off
  }
  if (now > nextChat) {
    say('chatter');
    nextChat = now + (25 + Math.random() * 20) * MINUTE;
  }
}

/* ---------- Once a second: naps, greetings, reminders ---------- */

let lastTick = Date.now();
let leftAt = null;

function tick() {
  const now = Date.now();
  const passed = now - lastTick;
  lastTick = now;
  const idle = powerMonitor.getSystemIdleTime() * SECOND;      // time since the last key press or mouse move
  const away = idle >= settings.napAfterMinutes * MINUTE;
  const laptopSlept = passed > 5 * MINUTE;

  if (laptopSlept) leftAt ??= now - passed;
  if (away) leftAt ??= now - idle;
  workingFor = laptopSlept || idle > 5 * MINUTE ? 0 : workingFor + passed;

  if (away && !nap.on && !reminding) setNap(true);
  if (!away && leftAt) {
    const gone = now - leftAt;
    leftAt = null;
    if (nap.on && !nap.chosen) setNap(false);
    if (gone > 3 * HOUR) greet();
    else if (gone > 15 * MINUTE) say('back', { asked: true, wave: true });
  }

  checkReminders(now);
}

/* ---------- The right-click menu ---------- */

const autoStart = { name: 'Teddy', path: process.execPath, args: [__dirname] };      // Electron adds the quotes itself
// Reads the real state, so it's also right after you switch him off in Task Manager.
const startsWithWindows = () => app.getLoginItemSettings(autoStart).launchItems.some(item => item.name === 'Teddy' && item.enabled);
const setStartsWithWindows = on => app.setLoginItemSettings({ ...autoStart, openAtLogin: on });

function buildMenu() {
  const toggle = (label, key, after = () => {}) => ({
    label, type: 'checkbox', checked: settings[key],
    click: item => { settings[key] = item.checked; saveSettings(); after(); },
  });
  const waiting = settings.reminders.map(r => ({
    label: `${r.text}  (${niceTime(r.at)})`,
    submenu: [{ label: 'Cancel this reminder', click: () => cancelReminder(r.id) }],
  }));
  return Menu.buildFromTemplate([
    { label: 'Chat with me…', click: openChat },
    { label: 'Remind me…', click: openReminderForm },
    ...(waiting.length ? [{ label: 'My reminders', submenu: waiting }] : []),
    { type: 'separator' },
    nap.on ? { label: 'Wake up', click: () => setNap(false) } : { label: 'Take a nap', click: () => setNap(true, true) },
    { type: 'separator' },
    toggle('Comment on the app I\'m using', 'reactToApps'),
    toggle('Remind me to take breaks', 'breakReminders', () => { workingFor = 0; }),
    toggle('Invisible in screen sharing and screenshots', 'hideWhenSharing', () => win.setContentProtection(settings.hideWhenSharing)),
    { label: 'Start when I sign in to Windows', type: 'checkbox', checked: startsWithWindows(), click: item => setStartsWithWindows(item.checked) },
    { type: 'separator' },
    { label: hidden ? 'Show him' : 'Hide him', ...(hotkeyWorks && { accelerator: HOTKEY, registerAccelerator: false }), click: () => setHidden(!hidden) },
    { label: 'Quit', click: () => app.quit() },
  ]);
}

function cancelReminder(id) {
  settings.reminders = settings.reminders.filter(r => r.id !== id);
  if (reminding === id) { reminding = null; send('hush'); }
  saveSettings();
}

// His own window never takes the keyboard away from the app you're typing in. But a menu needs a window
// that can, or it wouldn't close when you click elsewhere. So each menu gets a tiny one of its own.
// Removing it afterwards (hiding isn't enough) gives the keyboard back to your app.
function openMenu() {
  const host = new BaseWindow({ ...FLOATING, ...screen.getCursorScreenPoint(), width: 1, height: 1, title: 'Teddy menu' });
  host.show();
  menuOpen = true;
  buildMenu().popup({ window: host, callback: () => { menuOpen = false; setImmediate(() => { if (!host.isDestroyed()) host.destroy(); }); } });
}
ipcMain.on('menu', from(openMenu));

/* ---------- Start ---------- */

function start() {
  Menu.setApplicationMenu(null);
  session.defaultSession.webRequest.onBeforeRequest((request, answer) => answer({ cancel: !request.url.startsWith('file:') }));
  session.defaultSession.setPermissionRequestHandler((_page, _permission, answer) => answer(false));

  loadSettings();
  createTeddy();
  let started = false;
  ipcMain.on('ready', () => {
    setHidden(hidden);
    send('asleep', nap.on);
    reminding = null;            // if his page had to restart, a waiting reminder is shown again
    if (started) return;
    started = true;
    followCursor();
    setInterval(tick, SECOND);
    setInterval(() => speakUp().catch(logError), 5 * SECOND);
    setTimeout(() => {
      if (!firstRun) return greet();
      setStartsWithWindows(true);
      saveSettings();
      say('first hello', { asked: true, wave: true });
    }, 900);
  });

  tray = new Tray(ICON);
  tray.setToolTip('Teddy');
  tray.on('click', () => setHidden(!hidden));
  tray.on('right-click', () => tray.popUpContextMenu(buildMenu()));

  hotkeyWorks = globalShortcut.register(HOTKEY, () => setHidden(!hidden));
  for (const change of ['display-added', 'display-removed', 'display-metrics-changed']) {
    screen.on(change, () => { if (!grabbed) place(); });
  }
}

app.setAppUserModelId('personal.teddy');
app.disableHardwareAcceleration();      // for one small see-through window, this uses far less battery
if (app.requestSingleInstanceLock()) {
  app.on('second-instance', () => { if (win) { setHidden(false); setNap(false); greet(); } });
  app.whenReady().then(start);
} else {
  app.quit();      // he is already running
}
