'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const src = fs.readFileSync(path.join(__dirname, '../commands/kurogram.js'), 'utf8');
const first = src.indexOf('    // Carrossel: edita a própria publicação.');
const end = src.indexOf('    if (interaction.customId.startsWith("kurogram_more_"))', first);
assert(first >= 0 && end > first, 'Handler do carrossel público não encontrado');
const mediaHandler = src.slice(first, end);
assert.match(mediaHandler, /interaction\.update\(/, 'Navegação precisa atualizar a publicação diretamente');
assert.doesNotMatch(mediaHandler, /MessageFlags\.Ephemeral\s*\|\s*MessageFlags\.IsComponentsV2/, 'Carrossel não pode criar galeria privada');
assert.match(src, /getCarouselPageIndex\(interaction\.message, post\.id\)/, 'Like deve preservar a página selecionada');
assert.match(src, /getCarouselPageIndex\(message, post\.id\)/, 'Edição externa deve preservar a página selecionada');
assert.match(src, /attachments:\s*retainedAttachments\(interaction\.message\)/, 'As fotos anexadas devem ser preservadas');
assert.doesNotMatch(src, /privateViewerId/, 'As publicações não podem gerar visualização individual');

const post = {id:2484,guild_id:'600',channel_id:'601',message_id:'602'};
const media = [1,2,3,4,5].map(i=>({media_url:`https://cdn.discordapp.com/image-${i}.jpg`}));
const original = {id:post.message_id, attachments:{size:2, values:()=>['first','second']}, edit:async function(payload){this.edited=payload;}};
const context = {
  db:{kurogramGetPost:()=>post}, kurogramNext:{getPostMedia:()=>media},
  discordMessageContainsPostId:(msg,id)=>msg.correctPost===id,
  retainedAttachments:msg=>[...msg.attachments.values()],
  buildPostContainer:(_g,_p,url,page)=>({url,page}),
  resolveMediaPageRef:(_p,msg,page)=>`${msg.id || 'public'}-image-${page}`,
  MessageFlags:{Ephemeral:64}, console
};
const handler = vm.runInNewContext(`async function handle(interaction){${mediaHandler}return false;} handle`,context);
const uid='123456789012345678';
function newInteraction(customId){
  const calls=[];
  return {customId, user:{id:uid},guildId:'600',message:{id:'public',correctPost:2484,attachments:{size:5,values:()=>['1','2','3','4','5']}},
    client:{channels:{fetch:async()=>({messages:{fetch:async()=>original}})}}, calls,
    reply:async data=>{calls.push(['reply',data]);},
    deferUpdate:async()=>{calls.push(['deferUpdate']);},
    update:async data=>{calls.push(['update',data]);}
  };
}
(async()=>{
  const publicClick=newInteraction('kurogram_media_2484_1');
  assert.equal(await handler(publicClick),true);
  assert.deepEqual(publicClick.calls.map(x=>x[0]),['update']);
  assert.equal(publicClick.calls[0][1].components[0].page,1);
  assert.equal(publicClick.calls[0][1].components[0].url,'public-image-1');
  assert.deepEqual(publicClick.calls[0][1].attachments,['1','2','3','4','5']);
  const invalid=newInteraction('kurogram_media_2484_9');
  assert.equal(await handler(invalid),true);
  assert.deepEqual(invalid.calls.map(x=>x[0]),['reply']);
  const wrongPost=newInteraction('kurogram_media_2484_1');
  wrongPost.message.correctPost=4000;
  assert.equal(await handler(wrongPost),true);
  assert.deepEqual(wrongPost.calls.map(x=>x[0]),['reply']);
  // Old personal buttons still operate the public post, without opening another private copy.
  const legacy=newInteraction(`kurogram_private_media_2484_${uid}_3`);
  assert.equal(await handler(legacy),true);
  assert.deepEqual(legacy.calls.map(x=>x[0]),['deferUpdate']);
  assert.equal(original.edited.components[0].page,3);
  assert.equal(original.edited.components[0].url,'602-image-3');
  const wrongViewer=newInteraction('kurogram_private_media_2484_987654321012345678_2');
  assert.equal(await handler(wrongViewer),true);
  assert.deepEqual(wrongViewer.calls.map(x=>x[0]),['reply']);
  console.log('✅ Kurogram: botões públicos, imagens preservadas, reações e compatibilidade validados.');
})().catch(error=>{console.error(error);process.exitCode=1;});
