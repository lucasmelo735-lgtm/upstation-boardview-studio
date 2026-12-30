const { contextBridge, ipcRenderer, webUtils } = require('electron');
contextBridge.exposeInMainWorld('upstationLibrary', {
  takeShellFile:()=>ipcRenderer.invoke('library:takeShellFile'),
  openDataFolder:()=>ipcRenderer.invoke('library:openDataFolder'),
  inspectArchive: (bytes,name) => ipcRenderer.invoke('library:inspectArchive',bytes,name),
  readArchive: (id,entry) => ipcRenderer.invoke('library:readArchive',id,entry),
  closeArchive: (id=null) => ipcRenderer.invoke('library:closeArchive',id),
  listRepairBoards:()=>ipcRenderer.invoke('library:listRepairBoards'),
  readRepairJournal:hash=>ipcRenderer.invoke('library:readRepairJournal',hash),
  listRecordBackups: (hash,type) => ipcRenderer.invoke('library:listRecordBackups',hash,type),
  readRecord: (hash, type) => ipcRenderer.invoke('library:readRecord', hash, type),
  writeRecord: (hash, type, value) => ipcRenderer.invoke('library:writeRecord', hash, type, value),
  inspectOpenedDocument: file => {
    const path=webUtils.getPathForFile(file);
    return path?ipcRenderer.invoke('library:inspectOpenedDocument',path):Promise.resolve(null);
  },
  inspectOpenedDocuments: files => {
    const paths=Array.from(files||[],f=>webUtils.getPathForFile(f)).filter(Boolean);
    return paths.length===files.length&&paths.length?ipcRenderer.invoke('library:inspectOpenedDocuments',paths):Promise.resolve(null);
  },
  inspectCatalogBatch: (selection,completeFolder=false) => ipcRenderer.invoke('library:inspectCatalogBatch',selection,completeFolder===true),
  inspectCatalogDocument: id => ipcRenderer.invoke('library:inspectCatalogDocument',id),
  inspectBatch: () => ipcRenderer.invoke('library:inspectBatch'),
  organizeBatch: (fields,id) => ipcRenderer.invoke('library:organizeBatch', fields,id),
  quarantineDuplicate: (hash,path,keep) => ipcRenderer.invoke('library:quarantineDuplicate',hash,path,keep),
  listQuarantine: () => ipcRenderer.invoke('library:listQuarantine'),
  restoreDuplicate: (root,id) => ipcRenderer.invoke('library:restoreDuplicate',root,id),
  auditStatus:()=>ipcRenderer.invoke('library:auditStatus'),
  pauseAudit:paused=>ipcRenderer.invoke('library:pauseAudit',paused),
  auditCollection: () => ipcRenderer.invoke('library:auditCollection'),
  selectEvidenceRoot:()=>ipcRenderer.invoke('library:selectEvidenceRoot'),
  disableEvidenceRoot:()=>ipcRenderer.invoke('library:disableEvidenceRoot'),
  configuration:()=>ipcRenderer.invoke('library:configuration'),
  reconnectLibrary:()=>ipcRenderer.invoke('library:reconnect'),
  disableLibrary:()=>ipcRenderer.invoke('library:disable'),
  listSources: () => ipcRenderer.invoke('library:list'),
  addSource: type => ipcRenderer.invoke('library:folders', type),
  scanStatus:()=>ipcRenderer.invoke('library:scanStatus'),
  pauseScan:paused=>ipcRenderer.invoke('library:pauseScan',paused),
  cancelScan:()=>ipcRenderer.invoke('library:cancelScan'),
  scan: force => ipcRenderer.invoke('library:scan',force===true),
  listCatalogArchives:(offset=0,query='')=>ipcRenderer.invoke('library:listCatalogArchives',offset,query),
  inspectCatalogArchive:(id,selection=null)=>ipcRenderer.invoke('library:inspectCatalogArchive',id,selection),
  inspectArchiveBatch:(id,selection)=>ipcRenderer.invoke('library:inspectArchiveBatch',id,selection),
  archiveProposals:(id,force=false)=>ipcRenderer.invoke('library:archiveProposals',id,force),
  cancelArchiveAnalysis:()=>ipcRenderer.invoke('library:cancelArchiveAnalysis'),
  enqueueArchives:selections=>ipcRenderer.invoke('library:enqueueArchives',selections),
  organizationQueue:offset=>ipcRenderer.invoke('library:organizationQueue',offset),
  dismissOrganization:id=>ipcRenderer.invoke('library:dismissOrganization',id),
  runOrganization:()=>ipcRenderer.invoke('library:runOrganization'),
  bulkProposals:(offset=0,query='')=>ipcRenderer.invoke('library:bulkProposals',offset,query),
  bulkStatus:()=>ipcRenderer.invoke('library:bulkStatus'),
  cancelBulk:()=>ipcRenderer.invoke('library:cancelBulk'),
  organizeBulk:(codes,queueOnly=false)=>ipcRenderer.invoke('library:organizeBulk',codes,queueOnly),
  reviewQueue:(offset,query='')=>ipcRenderer.invoke('library:reviewQueue',offset,query),
  reviewCandidates:(code,offset=0)=>ipcRenderer.invoke('library:reviewCandidates',code,offset),
  searchPlates: (query,offset=0,keys=null,branch=[],documentType='all',facets={},graphical=false) => ipcRenderer.invoke('library:searchPlates',query,offset,keys,branch,documentType,facets,graphical),
  browsePlateFolders:(branch=[],offset=0,query='',documentType='all',graphical=false)=>ipcRenderer.invoke('library:browsePlateFolders',branch,offset,query,documentType,graphical),
  readSchematicEvidence:(id,hash)=>ipcRenderer.invoke('library:readSchematicEvidence',id,hash),
  openEquipmentFolder:(id,sha256)=>ipcRenderer.invoke('library:openEquipmentFolder',id,sha256),
  listExclusions:()=>ipcRenderer.invoke('library:listExclusions'),
  excludeCatalog:(id,sha256,scope)=>ipcRenderer.invoke('library:excludeCatalog',id,sha256,scope),
  restoreCatalog:id=>ipcRenderer.invoke('library:restoreCatalog',id),
  linkEquipment: (ids,identity) => ipcRenderer.invoke('library:linkEquipment',ids,identity),
  unlinkEquipment: id => ipcRenderer.invoke('library:unlinkEquipment',id),
  search: query => ipcRenderer.invoke('library:search', query),
  organize: (id, fields) => ipcRenderer.invoke('library:organize', id, fields),
  addCompatibleModels: (id,models) => ipcRenderer.invoke('library:addCompatibleModels',id,models),
  candidateRecords:(id,hash)=>ipcRenderer.invoke('library:candidateRecords',id,hash),
  equipmentRecordsByHash:hash=>ipcRenderer.invoke('library:equipmentRecordsByHash',hash),
  openEquipmentByHash: hash => ipcRenderer.invoke('library:equipmentByHash',hash),
  openEquipment: (id,selectedOnly=false) => ipcRenderer.invoke('library:equipment',id,selectedOnly),
  openDocument: (id, page = null) => ipcRenderer.invoke('library:open', id, page),
});

window.addEventListener('dragover', e => {
 if(e.isTrusted && e.target.closest?.('[data-role="import-drop"]')) e.preventDefault();
}, true);
window.addEventListener('drop', async e => {
 if(!e.isTrusted || !e.target.closest?.('[data-role="import-drop"]')) return;
 e.preventDefault(); e.stopImmediatePropagation();
 try {
  const paths=Array.from(e.dataTransfer.files,f=>webUtils.getPathForFile(f)).filter(Boolean);
  const result=await ipcRenderer.invoke('library:inspectDroppedBatch',paths);
  window.dispatchEvent(new CustomEvent('upstation-import-ready',{detail:JSON.stringify(result)}));
 } catch(error) { window.dispatchEvent(new CustomEvent('upstation-import-error',{detail:error.message})); }
},true);


ipcRenderer.on('library:shellFilesPending',()=>window.dispatchEvent(new Event('upstation-shell-files')));
