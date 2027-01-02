'use strict';

// Lets you talk to Teddy, with the voice typing of Windows. That types what you say into the chat, like a keyboard.
//
// voice.ps1 opens it, and watches the microphone. It is only on after you press the microphone in the chat or the hotkey. It goes
// off when the cursor leaves the text field, so the chat does that when you are done (see ui/chat.js), and you do it when you go
// to another window. Opening the helper takes a moment, so after the first time it stays ready for a while.

const { startHelper } = require('./helper');

const STAY_READY = 30 * 60_000;

// What went wrong, what you can do about it, and the page of the Windows settings that helps.
const PROBLEMS = {
  none: ['I can\'t find a microphone.'],
  front: ['Another window was in front, so I didn\'t listen. Click in the text field below and press 🎤 again.'],
  locked: ['Windows doesn\'t let anyone use the microphone. On the page I just opened, switch on "Microphone access" and '
    + '"Let apps access your microphone". Then press 🎤 again.', 'ms-settings:privacy-microphone'],
  online: ['Windows doesn\'t write down what you say yet. On the page I just opened, switch on "Online speech recognition". '
    + 'From then on, what you say to me goes to Microsoft, who turn it into text. Then press 🎤 again.', 'ms-settings:privacy-speech'],
  silent: ['The voice typing of Windows didn\'t start. Click in the text field below and press the Windows key + H. '
    + 'Then Windows tells you what is wrong.'],
  'still on': ['The voice typing of Windows doesn\'t want to stop. Press the Windows key + H to switch the microphone off.'],
};

// onState: 'soon' while the voice typing opens, 'now' while the microphone is on, 'off' afterwards. onTrouble gets the reason if it
// doesn't work, and maybe a page of the Windows settings.
function openEar({ onState, onTrouble }) {
  let helper = null, state = 'off', timer = 0;

  function set(now) {
    state = now;
    clearTimeout(timer);
    if (state === 'off') timer = setTimeout(close, STAY_READY);
    onState(state);
  }
  // If the microphone is still on, the helper switches it off before it goes.
  function close() {
    clearTimeout(timer);
    helper?.end();
    helper = null;
  }
  function hear({ on, problem }) {
    if (state === 'off') return;
    if (on) return set('now');
    set('off');
    if (problem) onTrouble(...PROBLEMS[problem]);
  }

  // The microphone stays off with this.
  function getReady() {
    helper ??= startHelper('voice', {}, hear, () => {
      helper = null;
      if (state !== 'off') hear({ problem: 'silent' });
    });
    if (state === 'off') { clearTimeout(timer); timer = setTimeout(close, STAY_READY); }
  }

  return {
    getReady,
    // window: the number Windows gave the chat window. It has to be in front, with the cursor in the text field.
    listen(window) {
      if (state !== 'off') return;
      set('soon');
      getReady();
      helper.send(`listen ${window}`);
    },
    // Makes sure that the microphone goes off. onState tells when it is.
    stop() { if (state !== 'off') helper?.send('stop'); },
    close,
  };
}

module.exports = { openEar };
