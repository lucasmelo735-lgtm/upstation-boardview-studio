const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('upstationLibrary', {
  readRecord: (hash, type) => ipcRenderer.invoke('library:readRecord', hash, type),
  writeRecord: (hash, type, value) => ipcRenderer.invoke('library:writeRecord', hash, type, value),
  inspectBatch: () => ipcRenderer.invoke('library:inspectBatch'),
  organizeBatch: fields => ipcRenderer.invoke('library:organizeBatch', fields),
  listSources: () => ipcRenderer.invoke('library:list'),
  addSource: type => ipcRenderer.invoke('library:folders', type),
  scan: () => ipcRenderer.invoke('library:scan'),
  search: query => ipcRenderer.invoke('library:search', query),
  organize: (id, fields) => ipcRenderer.invoke('library:organize', id, fields),
  openDocument: (id, page = null) => ipcRenderer.invoke('library:open', id, page),
});
