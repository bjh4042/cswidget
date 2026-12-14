const { contextBridge, ipcRenderer } = require('electron');

// 문제 알리기·의견 보내기 창: 적은 내용을 앱에 넘기고 보낸 결과만 받습니다.
contextBridge.exposeInMainWorld('lessonReport', {
  info() {
    return ipcRenderer.invoke('report:info');
  },
  send(report) {
    if (!report || typeof report !== 'object') return Promise.resolve({ ok:false });
    const { kind, text, contact, details } = report;
    return ipcRenderer.invoke('report:send', {
      kind:String(kind ?? '').slice(0, 10), text:String(text ?? '').slice(0, 2000),
      contact:String(contact ?? '').slice(0, 80), details:details === true
    });
  },
  action(name) {
    if (['board', 'copy', 'close'].includes(name)) ipcRenderer.send('report:action', name);
  }
});
