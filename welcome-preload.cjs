const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('lessonWelcome', {
  setup(handler) {
    ipcRenderer.on('welcome:setup', (_event, data) => handler(data));
  },
  regions(query, live) {
    return ipcRenderer.invoke('welcome:regions', String(query ?? '').slice(0, 30), live === true);
  },
  done(choice) {
    if (choice && typeof choice === 'object') ipcRenderer.send('welcome:done', {
      myGrade:Number(choice.myGrade), fontScale:Number(choice.fontScale), startOnLogin:choice.startOnLogin === true,
      morningSong:choice.morningSong === true, only:choice.only === 'region' ? 'region' : '',
      region:choice.region && typeof choice.region === 'object'
        ? { label:String(choice.region.label).slice(0, 60), lat:Number(choice.region.lat), lon:Number(choice.region.lon) } : null
    });
  }
});
