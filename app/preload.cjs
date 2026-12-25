// The little the page can ask of the app. Keys go in and never come out.
const { contextBridge, ipcRenderer } = require('electron');
const ask = (name) => (...a) => ipcRenderer.invoke(`margin:${name}`, ...a);
contextBridge.exposeInMainWorld('marginApp', { status: ask('status'), connect: ask('connect'), signIn: ask('signIn'), cancel: ask('cancel'), choose: ask('choose'), signOut: ask('signOut'), remove: ask('remove'), order: ask('order'), adopt: ask('adopt'), share: ask('share'), google: ask('google') });
