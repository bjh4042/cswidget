const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('lessonPanel', {
  receive(handler) {
    ipcRenderer.on('panel:view', (_event, view) => handler(view));
  },
  command(action, id) {
    if (['ready','close','expand','browse','back','open','refresh','read','timer','date','favorite','next-pick','snooze','share','search','usage','size','basket','unbasket','upcoming','settings','shareBasket','tour'].includes(action)) ipcRenderer.send('panel:command', action, id);
  }
});
