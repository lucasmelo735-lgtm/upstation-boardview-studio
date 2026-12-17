// The independent PDF viewer has no filesystem/catalog IPC bridge.
// Its same-origin workspace synchronization uses BroadcastChannel and IndexedDB.
window.opener=null;
