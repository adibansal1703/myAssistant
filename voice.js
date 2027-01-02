'use strict';

// Lets you talk to Teddy. voice.ps1 does the listening, with the speech recognition of Windows itself.
//
// The microphone is only on after you press the microphone in the chat or the hotkey, and only for one sentence. Getting ready
// takes Windows a few seconds, so after the first time the helper stays ready for a while. The microphone is off then.

const { startHelper } = require('./helper');

const STAY_READY = 30 * 60_000;

// What Windows says when it can't listen, what that means for you, and the page of the Windows settings that helps.
const PROBLEMS = {
  '0x80045509': ['Windows doesn\'t write down what you say yet. On the page I just opened, switch on "Online speech recognition". '
    + 'From then on, what you say to me goes to Microsoft, who turn it into text. Then press 🎤 again.', 'ms-settings:privacy-speech'],
  '0x80070005': ['Windows doesn\'t let me use the microphone. On the page I just opened, switch on "Let desktop apps access your microphone". '
    + 'Then press 🎤 again.', 'ms-settings:privacy-microphone'],
};
const STATUS = {
  MicrophoneUnavailable: 'I can\'t find a microphone, or another app is using it.',
  NetworkFailure: 'I need the internet to understand what you say.',
  AudioQualityFailure: 'I couldn\'t make that out. Try again, a bit closer to the microphone.',
};

// languages: the ones you use, the best first. onState: 'soon' while it gets ready, 'now' while the microphone is on, 'off'
// afterwards. onText gets what you said, or '' if you said nothing. onTrouble gets the reason if it doesn't work, and maybe
// a page of the Windows settings.
function openEar({ languages, onState, onText, onTrouble }) {
  let helper = null, state = 'off', timer = 0;

  function set(now) {
    state = now;
    clearTimeout(timer);
    if (state === 'off') timer = setTimeout(close, STAY_READY);
    onState(state);
  }
  function close() {
    clearTimeout(timer);
    helper?.stop();
    helper = null;
  }
  function hear({ listening, text, status, problem, words }) {
    if (state === 'off') return;      // you already stopped it
    if (listening) return set('now');
    set('off');
    if (problem) return onTrouble(...PROBLEMS[problem] ?? [`Windows couldn't listen: ${words || problem}`]);
    if (STATUS[status]) return onTrouble(STATUS[status]);
    onText(text.trim());
  }

  // The microphone stays off with this.
  function getReady() {
    helper ??= startHelper('voice', { TEDDY_LANGUAGES: languages.join(',') }, hear, () => {
      helper = null;
      if (state !== 'off') hear({ problem: 'it stopped' });
    });
    if (state === 'off') { clearTimeout(timer); timer = setTimeout(close, STAY_READY); }
  }

  return {
    getReady,
    listen() {
      if (state !== 'off') return;
      set('soon');
      getReady();
      helper.send('listen');
    },
    // You are done talking, before the silence says so. true: it was listening.
    enough() {
      if (state !== 'now') return false;
      helper.send('enough');
      return true;
    },
    // Never mind. Whatever it heard is thrown away.
    stop() {
      if (state === 'off') return;
      close();
      set('off');
    },
    close,
  };
}

module.exports = { openEar };
