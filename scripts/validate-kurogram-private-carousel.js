'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const src = fs.readFileSync(path.join(__dirname, '../commands/kurogram.js'), 'utf8');
const first = src.indexOf('    // Próxima/Anterior no post público: abre uma cópia efêmera');
const end = src.indexOf('    if (interaction.customId.startsWith("kurogram_more_"))', first);
assert(first >= 0 && end > first, 'Handler de galeria privada não encontrado');
const mediaHandler = src.slice(first, end);
assert.doesNotMatch(mediaHandler.replace(/\/\/[^\n]*/g, ""), /interaction\.update\(/, 'A galeria não pode atualizar a mensagem pública');
assert.match(mediaHandler, /MessageFlags\.Ephemeral\s*\|\s*MessageFlags\.IsComponentsV2/, 'Nova janela precisa ser privada e V2');
assert.match(mediaHandler, /interaction\.deferUpdate\(/, 'Precisa confirmar interações de páginas privadas imediatamente');
assert.match(mediaHandler, /viewerId !== interaction\.user\.id/, 'Proteger visualização de outros usuários');
assert.match(src, /prepareCenteredImage\(imageBuffer/, 'Fotos devem usar centralização');
assert.match(src, /if \(!privateViewerId\) container\.addActionRowComponents/, 'Ações públicas não devem ficar na visualização privada');

const responseFlags = {Ephemeral:64,IsComponentsV2:32768};
const post = {id:2484,guild_id:'600',channel_id:'601',message_id:'602'};
const media = [1,2,3,4,5].map(i=>({media_url:`https://cdn.discordapp.com/image-${i}.jpg`}));
class TextDisplayBuilder { setContent(content){this.content=content;return this;} }
const context = {
  db:{kurogramGetPost:()=>post},
  kurogramNext:{getPostMedia:()=>media},
  discordMessageContainsPostId:()=>true,
  resolvePrivateCarouselMedia:async(_client,_post,index)=>media[index].media_url,
  buildPostContainer:(_g,_p,url,page,options)=>({url,page,viewerId:options.privateViewerId}),
  TextDisplayBuilder,MessageFlags:responseFlags,console
};
const handler = vm.runInNewContext(`async function handle(interaction){${mediaHandler}return false;} handle`,context);
const uid='123456789012345678';
function newInteraction(customId){
  const calls=[];
  return {customId, user:{id:uid},guildId:'600',message:{},client:{},calls,
    reply:async data=>calls.push(['reply',data]),
    deferUpdate:async()=>calls.push(['deferUpdate']),
    editReply:async data=>calls.push(['editReply',data]),
    update:async()=>{throw new Error('Não pode atualizar o post público')}
  };
}
(async()=>{
  const publicClick=newInteraction('kurogram_media_2484_1');
  assert.equal(await handler(publicClick),true);
  assert.deepEqual(publicClick.calls.map(x=>x[0]),['reply','editReply']);
  assert.equal(publicClick.calls[0][1].flags,responseFlags.Ephemeral|responseFlags.IsComponentsV2);
  assert.equal(publicClick.calls[1][1].components[0].page,1);
  assert.equal(publicClick.calls[1][1].components[0].viewerId,uid);

  const personalClick=newInteraction(`kurogram_private_media_2484_${uid}_3`);
  assert.equal(await handler(personalClick),true);
  assert.deepEqual(personalClick.calls.map(x=>x[0]),['deferUpdate','editReply']);
  assert.equal(personalClick.calls[1][1].components[0].page,3);

  const чуж=newInteraction('kurogram_private_media_2484_987654321012345678_2');
  assert.equal(await handler(чуж),true);
  assert.deepEqual(чуж.calls.map(x=>x[0]),['reply']);
  assert.equal(чуж.calls[0][1].flags,responseFlags.Ephemeral);

  const a=src.indexOf('async function resolvePrivateCarouselMedia(');
  const b=src.indexOf('function formatPostDate(',a);
  assert(a>=0 && b>a, 'Media URL helper missing');
  const resolv=vm.runInNewContext(src.slice(a,b)+'\nresolvePrivateCarouselMedia', {
    kurogramNext:{getPostMedia:()=>media},console
  });
  const original={attachments:{size:2,values:()=>[
    {name:'kurogram-photo-2484.jpg',url:'https://cdn.discordapp.com/fresh-1.jpg'},
    {name:'kurogram-photo-2484-2.jpg',url:'https://cdn.discordapp.com/fresh-2.jpg'}
  ],first(){return this.values()[0]}}};
  original.attachments.first=()=>original.attachments.values()[0];
  const client={channels:{fetch:async()=>({messages:{fetch:async()=>original}})}};
  assert.equal(await resolv(client,post,1),'https://cdn.discordapp.com/fresh-2.jpg');
  assert.equal(await resolv(client,post,3),media[3].media_url);
  console.log('✅ Kurogram: navegação individual, interação privada, segurança e links validados.');
})().catch(err=>{console.error(err);process.exitCode=1});
