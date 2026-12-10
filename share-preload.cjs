const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('lessonShare', {
  receive(handler) {
    ipcRenderer.on('share:show', (_event, data) => handler(data));
  },
  command(action, value) {
    if (['copy', 'copy-colleague', 'close', 'fullscreen'].includes(action)) ipcRenderer.send('share:command', action, value);
  }
});
