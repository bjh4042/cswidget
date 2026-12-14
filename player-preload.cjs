const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('lessonPlayback', {
  window(action) {
    if (['fullscreen','display','share','present','mini'].includes(action)) ipcRenderer.send('player:window', action);
  },
  // 1번: 작게 띄우기가 켜지고 꺼질 때
  mini(handler) {
    ipcRenderer.removeAllListeners('player:mini');
    ipcRenderer.on('player:mini', (_event, on) => handler(on === true));
  },
  // 3번: 바구니의 다음 영상(영상이 끝났을 때)
  upnext(token, handler) {
    if (typeof token !== 'string' || token.length > 100) return;
    ipcRenderer.removeAllListeners('player:upnext');
    ipcRenderer.on('player:upnext', (_event, replyToken, next) => {
      if (replyToken === token && next && typeof next.id === 'string' && typeof next.title === 'string') handler({ id:next.id, title:next.title.slice(0, 120), order:String(next.order ?? '').slice(0, 10) });
    });
  },
  // 6번: 수업 화면이 켜지고 꺼질 때(켜질 때는 학생용 QR 그림)
  present(handler) {
    ipcRenderer.removeAllListeners('player:present');
    ipcRenderer.on('player:present', (_event, on, qr) => handler(on === true, typeof qr === 'string' && qr.startsWith('data:image/svg+xml;base64,') ? qr : ''));
  },
  // 2·3·6번: 영상 아래 '이어서' 줄(수업 순서 다음, 다음 편, 같은 그림책)
  follow(token, handler) {
    if (typeof token !== 'string' || token.length > 100) return;
    ipcRenderer.removeAllListeners('player:follow');
    ipcRenderer.on('player:follow', (_event, replyToken, list) => {
      if (replyToken === token && Array.isArray(list)) handler(list.slice(0, 8));
    });
    ipcRenderer.send('player:follow', token);
  },
  related(token, handler) {
    ipcRenderer.removeAllListeners('player:related');
    ipcRenderer.on('player:related', (_event, replyToken, list) => { if (replyToken === token) handler(Array.isArray(list) ? list : []); });
    ipcRenderer.send('player:related', token);
  },
  materials(token, handler) {
    ipcRenderer.removeAllListeners('player:materials');
    ipcRenderer.removeAllListeners('player:download');
    ipcRenderer.on('player:materials', (_event, replyToken, list, postUrl, more) => { if (replyToken === token) handler('list', Array.isArray(list) ? list : [], postUrl, Number.isFinite(more) ? more : 0); });
    ipcRenderer.on('player:download', (_event, replyToken, index, state, detail) => { if (replyToken === token) handler('download', index, state, detail); });
    ipcRenderer.send('player:materials', token);
  },
  material(token, index, action = '') {
    if (Number.isInteger(index) && index >= 0 && index < 64 && ['', 'open', 'folder'].includes(action)) ipcRenderer.send('player:material', token, index, action);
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
