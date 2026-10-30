'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const site=process.env.NEXORA_SITE_ROOT||path.resolve(root,'../site');
const file=p=>fs.readFileSync(p,'utf8');
const client=file(path.join(site,'assets/system-editor.js'));
const css=file(path.join(site,'assets/system-editor.css'));
const backend=file(path.join(root,'systems/web/server.js'));
const classes=file(path.join(root,'commands/turmas.js'));
const {validateAppearance,appearanceHash}=require('../systems/web/system-editor-core');
for(const template of ['sakura','aurora','royal','obsidian','gold']){
  assert(client.includes(`${template}:{color:`),`Paleta ${template} ausente`);
  for(const html of ['dashboard.html','painel.html']){
    assert(file(path.join(site,html)).includes(`data-se-preset="${template}"`),`Botão de ${template} ausente em ${html}`);
  }
}
for(const id of ['seChangeState','sePresets','seCompareOldColor','seCompareNewColor','seDiffCount','seReload']){
  assert(client.includes(id),`Cliente não usa ${id}`);
  for(const html of ['dashboard.html','painel.html'])assert(file(path.join(site,html)).includes(`id="${id}"`),`${id} ausente em ${html}`);
}
for(const token of ['savedFingerprint','maybeDiscard','editChanged','if(dirty)','setChangeState','async function selectRefresh()'])assert(client.includes(token),`Fluxo de rascunho não protege ${token}`);
assert(backend.includes('if (body.baseHash !== currentHash) return json(res,409,'),'API deve bloquear rascunho obsoleto');
assert(backend.includes('styleCoverage:fullStyle.has(m.key)'), 'Cobertura visual não comunicada');
assert.equal((classes.match(/applyModuleAppearance\(embed, guild.id, 'classes'/g)||[]).length,3,'Os três painéis de Turmas devem herdar aparência');
const old={useGlobalTheme:true};
assert.notEqual(appearanceHash(old),appearanceHash({...old,color:'#F1A7C6',useGlobalTheme:false}));
assert.equal(validateAppearance({color:'#f1a7c6'}).color,'#F1A7C6');
assert(css.includes('prefers-reduced-motion'),'Animações devem respeitar preferência de movimento reduzido');
console.log('✅ Studio 2: temas, prévia, proteções de rascunho, API e integração Turmas verificados estaticamente.');
