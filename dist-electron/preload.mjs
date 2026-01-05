"use strict";
const electron = require("electron");
electron.contextBridge.exposeInMainWorld("procedo", {
  dbCreate: () => electron.ipcRenderer.invoke("db:create"),
  dbOpen: () => electron.ipcRenderer.invoke("db:open"),
  dbOpenPath: (input) => electron.ipcRenderer.invoke("db:open_path", input),
  uiGetMode: () => electron.ipcRenderer.invoke("ui:get_mode"),
  uiSetMode: (input) => electron.ipcRenderer.invoke("ui:set_mode", input),
  settingsGet: () => electron.ipcRenderer.invoke("settings:get"),
  settingsUpdate: (input) => electron.ipcRenderer.invoke("settings:update", input),
  docCreate: (input) => electron.ipcRenderer.invoke("doc:create", input),
  docList: () => electron.ipcRenderer.invoke("doc:list"),
  docGet: (input) => electron.ipcRenderer.invoke("doc:get", input),
  docUpdate: (input) => electron.ipcRenderer.invoke("doc:update", input),
  docDelete: (input) => electron.ipcRenderer.invoke("doc:delete", input),
  stepCreate: (input) => electron.ipcRenderer.invoke("step:create", input),
  stepList: (input) => electron.ipcRenderer.invoke("step:list", input),
  stepUpdate: (input) => electron.ipcRenderer.invoke("step:update", input),
  stepDelete: (input) => electron.ipcRenderer.invoke("step:delete", input),
  imageAdd: (input) => electron.ipcRenderer.invoke("image:add", input),
  imageList: (input) => electron.ipcRenderer.invoke("image:list", input),
  stepImageList: (input) => electron.ipcRenderer.invoke("step_image:list", input),
  stepImageLink: (input) => electron.ipcRenderer.invoke("step_image:link", input),
  stepImageUnlink: (input) => electron.ipcRenderer.invoke("step_image:unlink", input),
  imageGet: (input) => electron.ipcRenderer.invoke("image:get", input),
  imageDelete: (input) => electron.ipcRenderer.invoke("image:delete", input)
});
