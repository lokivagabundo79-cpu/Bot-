'use strict';
// Contract tests only; live Discord and SQLite integration need separate deployment tests.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const site=path.resolve(root,'../site');
const load=file=>fs.readFileSync(path.join(root,file),'utf8');
const api=load('systems/web/server.js'),store=load('systems/web/community-suite-db.js'),modules=load('config/modules.js');
for(const route of ['clubs/official','journalism/settings','journalism/:articleId/action','sports/athletes','sports/events','sports/seasons'])assert(api.includes(route),`Route missing: ${route}`);
for(const key of ['journalism','sports','clubs'])assert(modules.includes(`key: "${key}"`),`Catalog missing: ${key}`);
assert(store.includes("p.status='APROVADA'"),'Official club list must only include approved proposals');
assert(store.includes('WHERE guild_id=?'),'Multi-server scoping missing');
assert(store.includes('UNIQUE(guild_id,idempotency_key)'),'Sports idempotency missing');
assert(store.includes('sc.event_id IN (SELECT id FROM nx_sports_events WHERE guild_id=a.guild_id AND season_id=?)'),'Season filter missing from sports ranking');
assert(api.includes("'journalism'") && api.includes("'sports'"),'Journalism/sports backend authorizations missing');
assert(load('commands/ficha.js').includes('ForumLayoutType.ListView'),'Whitelist native forum should use list view');
assert(load('commands/jornalismo.js').includes('handleModal'),'Discord journalism submission missing');
assert(load('commands/ranking-atletas.js').includes('leaderboard'),'Discord sports ranking missing');
for(const page of ['dashboard.html','painel.html']){
 const html=fs.readFileSync(path.join(site,page),'utf8');
 for(const id of ['view-clubs','nxOfficialClubs','view-journalism','nxNewsForm','view-sports','nxEventForm','nxSuggestNews'])assert(html.includes(`id="${id}"`),`${page}: ${id} missing`);
 assert(html.includes('assets/community-suite.js?v='),`${page}: missing frontend suite JS`);
}
console.log('✅ Suite Comunidade: integrações estruturais, guild-scope, Whitelist, Clubes, Jornalismo, Ranking e Editor confirmados estaticamente.');
