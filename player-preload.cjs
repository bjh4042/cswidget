const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('lessonPlayback', {
  window(action) {
    if (['fullscreen','display','share'].includes(action)) ipcRenderer.send('player:window', action);
  },
  related(token, handler) {
    ipcRenderer.removeAllListeners('player:related');
    ipcRenderer.on('player:related', (_event, replyToken, list) => { if (replyToken === token) handler(Array.isArray(list) ? list : []); });
    ipcRenderer.send('player:related', token);
  },
  materials(token, handler) {
    ipcRenderer.removeAllListeners('player:materials');
    ipcRenderer.removeAllListeners('player:download');
    ipcRenderer.on('player:materials', (_event, replyToken, list, postUrl) => { if (replyToken === token) handler('list', Array.isArray(list) ? list : [], postUrl); });
    ipcRenderer.on('player:download', (_event, replyToken, index, state, detail) => { if (replyToken === token) handler('download', index, state, detail); });
    ipcRenderer.send('player:materials', token);
  },
  material(token, index, action = '') {
    if (Number.isInteger(index) && index >= 0 && index < 20 && ['', 'open', 'folder'].includes(action)) ipcRenderer.send('player:material', token, index, action);
  },
  open(id) {
    if (typeof id === 'string' && id.length <= 300) ipcRenderer.send('player:open', id);
  },
  report(token, position, ended) {
    if (typeof token === 'string' && token.length <= 40 && Number.isFinite(position) && typeof ended === 'boolean') {
      ipcRenderer.send('player:progress',token,position,ended);
    }
  }
});
