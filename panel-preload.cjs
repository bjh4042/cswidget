const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('lessonPanel', {
  receive(handler) {
    ipcRenderer.on('panel:view', (_event, view) => handler(view));
  },
  chime(handler) {
    ipcRenderer.on('panel:chime', () => handler());
  },
  command(action, id) {
    if (['ready','close','expand','browse','back','open','refresh','read','timer','date','favorite','next-pick','snooze','share','search','usage','size','basket','unbasket','upcoming','settings','shareBasket','tour','update-install','update-later','basketPeriod','playBasket','undo','unused'].includes(action)) ipcRenderer.send('panel:command', action, id);
  }
});
