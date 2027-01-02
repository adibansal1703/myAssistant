'use strict';

// The only bridge between Teddy's drawing (ui/) and main.js.
// ui/ can use these message names and nothing else on the computer.

const { contextBridge, ipcRenderer } = require('electron');

const TO_MAIN = ['ready', 'touching', 'grab', 'drag', 'drop', 'poke', 'petted', 'menu', 'chat', 'answer', 'stop', 'alarm', 'name', 'listen'];
const TO_TEDDY = ['say', 'hush', 'asleep', 'layout', 'cursor', 'talk', 'peek', 'ring', 'step', 'ask', 'answered', 'reply',
  'key', 'hearing', 'heard'];

contextBridge.exposeInMainWorld('teddy', {
  send(name, data) {
    if (TO_MAIN.includes(name)) ipcRenderer.send(name, data);
  },
  on(name, handler) {
    if (TO_TEDDY.includes(name)) ipcRenderer.on(name, (_event, data) => handler(data));
  },
});
