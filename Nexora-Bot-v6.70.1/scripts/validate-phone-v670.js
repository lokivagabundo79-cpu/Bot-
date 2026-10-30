'use strict';
// Static contract regression tests. These do not replace in-Discord end-to-end testing.
const fs=require('node:fs');const path=require('node:path');const assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const routes=read('systems/web/phone-routes.js'),server=read('systems/web/server.js'),ui=read('systems/web/phone-activity/src/main.js');
const requiredEndpoints=['/api/phone/config','/api/phone/token','/api/phone/notes','/api/phone/agenda','/api/phone/organizations','/api/phone/notifications','/api/phone/notifications/read','/api/phone/saved','/recover-media','/comments','/follow'];
for(const endpoint of requiredEndpoints)assert.ok((routes+server).includes(endpoint),'API ausente: '+endpoint);
for(const table of ['nexora_phone_notes','nexora_phone_appointments','nexora_phone_saved_posts'])assert.ok(routes.includes('CREATE TABLE IF NOT EXISTS '+table),'Tabela sem migration: '+table);
for(const component of ['function notes()','function agenda()','function notifications()','function organizations()','function postCard(','function otherprofile()','data-swipe-post','tagName===\'VIDEO\'','DiscordSDK','commands.authenticate'])assert.ok(ui.includes(component),'Componente ausente: '+component);
assert.match(routes,/guild\.members\.fetch\(session\.userId\)/,'Autorização de membro ausente');
assert.match(routes,/const session=sessionFor\(req\)/,'Autorização de sessão ausente');
assert.match(routes,/if \(pathname === '\/api\/phone\/config'\) return false/,'config pública bloqueada');
assert.match(server,/res\.removeHeader\('x-frame-options'\)/,'Activity bloqueada pelo X-Frame-Options');
assert.match(routes,/getMember\(targetGuild,o\.id,uid\)\?\.status/,'Visibilidade das organizações incompleta');
assert.match(ui,/https:/,'URL de mídia segura ausente');
assert.ok(!/\b(process\.env\.TOKEN|DISCORD_CLIENT_SECRET|client_secret)\b/.test(ui),'Segredos na aplicação cliente');
console.log('✅ Nexora Phone v6.70: contratos, navegação, isolamento e recursos básicos verificados.');
