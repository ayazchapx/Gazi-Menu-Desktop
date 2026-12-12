"use strict";var{contextBridge:i,ipcRenderer:r}=require("electron");i.exposeInMainWorld("gazi2fa",{submit:e=>r.send("gm-2fa-kod",String(e||""))});
