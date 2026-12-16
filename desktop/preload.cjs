const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('upstationLibrary', {
  listSources: () => ipcRenderer.invoke('library:list'),
  addSource: type => ipcRenderer.invoke('library:folders', type),
  scan: () => ipcRenderer.invoke('library:scan'),
  search: query => ipcRenderer.invoke('library:search', query),
  organize: (id, fields) => ipcRenderer.invoke('library:organize', id, fields),
  openDocument: (id, page = null) => ipcRenderer.invoke('library:open', id, page),
});
