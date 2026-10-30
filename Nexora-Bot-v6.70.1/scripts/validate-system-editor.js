'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { validateAppearance, appearanceHash } = require('../systems/web/system-editor-core');
const root = path.resolve(__dirname,'..');
const site = process.env.NEXORA_SITE_ROOT || path.resolve(root,'../site');
const server=fs.readFileSync(path.join(root,'systems/web/server.js'),'utf8');
const db=fs.readFileSync(path.join(root,'systems/web/system-editor-db.js'),'utf8');
const view=fs.readFileSync(path.join(site,'dashboard.html'),'utf8');
const app=fs.readFileSync(path.join(site,'assets/system-editor.js'),'utf8');
function shouldFail(value){assert.throws(()=>validateAppearance(value));}
const first=validateAppearance({useGlobalTheme:false,color:'#abCdef',footer:'Teste',showTimestamp:false});
assert.equal(first.color,'#ABCDEF');
assert.equal(appearanceHash(first),appearanceHash({...first}),'Hashes devem ser determinísticos');
assert.notEqual(appearanceHash(first),appearanceHash({...first,footer:'Outro'}),'Hash deve detectar edições concorrentes');
for (const obj of [{color:'red'},{color:'#12345'},{bannerUrl:'javascript:alert(1)'},{footer:'Primeira\nLinha'},{emoji:'x'.repeat(21)}, {unknown:'campo'}])shouldFail(obj);
for(const pathText of [
  '/api/guild/:guildId/system-editor',
  '/api/guild/:guildId/system-editor/:moduleKey/draft',
  '/api/guild/:guildId/system-editor/:moduleKey/publish',
  '/api/guild/:guildId/system-editor/:moduleKey/restore'
]) assert(server.includes(pathText),'Endpoint ausente: '+pathText);
for(const word of ['requireGuildAccess','requireActiveLicense','snapshotBefore','editorAppearanceHash','webDb.addGuildAudit'])assert(server.includes(word),'Falta controle: '+word);
for(const token of ['guild_id TEXT NOT NULL','actor_id TEXT NOT NULL','base_hash TEXT NOT NULL','PRIMARY KEY (guild_id, module_key, actor_id)','PRIMARY KEY (guild_id, module_key, version)'])assert(db.includes(token),'Isolamento/histórico não configurados: '+token);
for(const name of ['seCatalog','sePanel','sePreviewTitle','sePublish','seRestore','seSaveDraft','seStatus'])assert(view.includes(`id="${name}"`),'UI não tem '+name);
assert(app.includes('ctx.api(')&&app.includes('onGuildUpdated'),'Editor não está conectado à API compartilhada.');
console.log('✅ Editor de Sistemas: validação, hashing, catálogo, rotas e contratos estáticos aprovados.');
