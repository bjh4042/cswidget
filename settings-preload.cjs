const { contextBridge, ipcRenderer } = require('electron');

// 설정 창: 현재 설정을 받아 보여 주고, 바꾼 값 하나와 버튼 동작만 보냅니다.
contextBridge.exposeInMainWorld('lessonSettings', {
  state() {
    return ipcRenderer.invoke('settings:state');
  },
  changed(handler) {
    ipcRenderer.removeAllListeners('settings:state');
    ipcRenderer.on('settings:state', (_event, state) => handler(state));
  },
  set(key, value) {
    if (typeof key === 'string' && key.length <= 30 && ['string', 'number', 'boolean'].includes(typeof value)) ipcRenderer.send('settings:set', key, value);
  },
  action(name) {
    if (typeof name === 'string' && name.length <= 30) ipcRenderer.send('settings:action', name);
  }
});
