const { contextBridge, ipcRenderer } = require('electron');

// 업데이트 내역 창: 이번 버전에서 바뀐 점(앱에 든 release-notes.md)을 받아 보여 줍니다.
contextBridge.exposeInMainWorld('lessonWhatsNew', {
  notes() {
    return ipcRenderer.invoke('whatsnew:notes');
  },
  close() {
    ipcRenderer.send('whatsnew:close');
  }
});
