// Regression tests for carousel pagination: no Discord credentials required.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const src = fs.readFileSync(path.join(__dirname,'../commands/kurogram.js'),'utf8');
const dbSrc = fs.readFileSync(path.join(__dirname,'../systems/kurogram-next/database.js'),'utf8');
const a = src.indexOf('function getCarouselPageIndex(');
const b = src.indexOf('/* =========================================================\n   NOVO CARD DO KUROGRAM', a);
assert(a >= 0 && b > a, 'Funções de carrossel ausentes');
class ButtonBuilder {
  setCustomId(id){this.customId=id;return this}
  setEmoji(emoji){this.emoji=emoji;return this}
  setLabel(label){this.label=label;return this}
  setStyle(style){this.style=style;return this}
  setDisabled(disabled){this.disabled=disabled;return this}
}
class ActionRowBuilder { constructor(){this.components=[];} addComponents(...parts){this.components.push(...parts);return this;} }
const testMedia = [
  {media_url:'https://cdn.discordapp.com/old-photo1.jpg'},
  {media_url:'https://cdn.discordapp.com/old-photo2.jpg'},
  {media_url:'https://cdn.discordapp.com/old-photo3.jpg'},
];
const context = {
  serializeMessageComponents: msg => msg.components,
  collectComponentStrings: (json,filter) => {
    const out=[];
    function walk(o) { if (Array.isArray(o)) return o.forEach(walk); if (!o||typeof o!=='object')return;
      for (const [k,v] of Object.entries(o)) if (typeof v==='string' && filter.has(k)) out.push(v); else if (typeof v==='object')walk(v);
    }
    walk(json);return out;
  },
  kurogramNext:{getPostMedia:()=>testMedia},
  resolveMediaRef:()=> 'attachment://kurogram-photo-42.jpg',
  ButtonBuilder,ActionRowBuilder,ButtonStyle:{Secondary:2},
};
const fn=vm.runInNewContext(src.slice(a,b)+'\n({getCarouselPageIndex,resolveMediaPageRef,buildCarouselButtons,formatPostDate})', context);
const post={id:42,guild_id:'1',created_at:Date.UTC(2026,9,27,20,0),image_url:'https://cdn.discordapp.com/old-photo1.jpg'};
assert.equal(fn.getCarouselPageIndex({components:[{components:[{custom_id:'kurogram_media_pos_42_2'}]}]},42),2);
assert.equal(fn.getCarouselPageIndex({components:[]},42),0);
assert.equal(fn.getCarouselPageIndex({components:[{components:[{custom_id:'kurogram_media_pos_43_2'}]}]},42),0);
assert.equal(fn.resolveMediaPageRef(post,{attachments:{size:3,values:()=>[
  {name:'kurogram-photo-42.jpg'},
  {name:'kurogram-photo-42-2.png'},
  {name:'kurogram-photo-42-3.png'},
]}},1),'attachment://kurogram-photo-42-2.png');
assert.equal(fn.resolveMediaPageRef(post,null,2),testMedia[2].media_url);
assert.equal(fn.buildCarouselButtons(42,0,3).components[0].disabled,true);
assert.equal(fn.buildCarouselButtons(42,0,3).components[2].customId,'kurogram_media_42_1');
assert(fn.buildCarouselButtons(42,1,3).components[1].label.includes('2 / 3'));
assert.equal(fn.buildCarouselButtons(42,2,3).components[2].disabled,true);
assert.equal(fn.buildCarouselButtons(42,1,3).components[2].customId,'kurogram_media_42_2');

assert.equal(fn.formatPostDate(post),'📅 <t:1793131200:D> • <t:1793131200:t>');
assert(src.includes(".setCustomId('kurogram_quick_location')"),'Campo de local no modal não foi adicionado');
assert(src.includes('location: location.slice(0, 100)'),'Local do rascunho não é passado à publicação');
assert(src.includes('kurogram_media_(\\d+)_(\\d+)'),'Handler de navegação ausente');
assert(src.includes('const postedAt = formatPostDate(post)'),'Data da publicação não exibida');
assert(dbSrc.includes('CREATE TABLE IF NOT EXISTS kurogram_post_details'),'Tabela de local ausente');
assert(dbSrc.includes('function getPostLocation('),'Consulta de local ausente');
console.log('✅ Kurogram: carrossel, data e local validados.');
