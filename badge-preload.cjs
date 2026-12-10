const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktopBadge', {
  gesture(action) {
    if (['start', 'move', 'end', 'cancel', 'menu', 'open', 'close', 'hover', 'leave'].includes(action)) ipcRenderer.send('badge:gesture', action);
  },
  mood(handler) {
    ipcRenderer.on('badge:mood', (_event, value) => { if (['gulp','hop','sway'].includes(value)) handler(value); });
  },
  dock(handler) {
    ipcRenderer.on('badge:dock', (_event, value) => handler(value === 'left' || value === 'right' ? value : ''));
  },
  unread(handler) {
    ipcRenderer.on('badge:unread', (_event, value) => handler(Number.isInteger(value) && value > 0 ? Math.min(value, 999) : 0));
  },
  appearance(theme, expanded, speaking) {
    ipcRenderer.on('badge:theme', (_event, value) => theme(value));
    ipcRenderer.on('badge:expanded', (_event, value) => expanded(value));
    ipcRenderer.on('badge:speaking', (_event, value) => speaking(value));
  }
});
