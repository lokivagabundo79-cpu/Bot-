const { AsyncLocalStorage } = require('node:async_hooks');

const storage = new AsyncLocalStorage();

function runWithModuleContext(moduleKey, fn) {
  return storage.run({ moduleKey: String(moduleKey || '').trim().toLowerCase() }, fn);
}

function getModuleContext() {
  return storage.getStore()?.moduleKey || '';
}

module.exports = { runWithModuleContext, getModuleContext };
