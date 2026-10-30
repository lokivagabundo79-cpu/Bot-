'use strict';
// Behavioral regressions for the Kurogram interface actually shipped in 6.71.x.
// Legacy tests for mutually exclusive public/private carousel designs are archived.
// Does not connect to Discord or use live credentials.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'commands/kurogram.js'), 'utf8');
const store = fs.readFileSync(path.join(root,'systems/kurogram-next/database.js'), 'utf8');
const plus = fs.readFileSync(path.join(root,'commands/kurogramplus.js'),'utf8');
const index = fs.readFileSync(path.join(root,'index.js'),'utf8');
function segment(start, end) {
  const a = source.indexOf(start);
  const b = source.indexOf(end,a + start.length);
  assert(a >= 0 && b > a, `Trecho não encontrado: ${start}`);
  return source.slice(a,b);
}
class Builder {
  constructor(){this.props={};this.components=[];}
  setCustomId(v){this.props.customId=v;return this;}
  setTitle(v){this.props.title=v;return this;}
  setLabel(v){this.props.label=v;return this;}
  setDescription(v){this.props.description=v;return this;}
  setStyle(v){this.props.style=v;return this;}
  setMaxLength(v){this.props.maxLength=v;return this;}
  setMinValues(v){this.props.minValues=v;return this;}
  setMaxValues(v){this.props.maxValues=v;return this;}
  setRequired(v){this.props.required=v;return this;}
  setPlaceholder(v){this.props.placeholder=v;return this;}
  setValue(v){this.props.value=v;return this;}
  setDefaultUsers(...v){this.props.defaults=v;return this;}
  setFileUploadComponent(v){this.props.child=v;return this;}
  setTextInputComponent(v){this.props.child=v;return this;}
  setUserSelectMenuComponent(v){this.props.child=v;return this;}
  addLabelComponents(...v){this.components.push(...v);return this;}
  addComponents(...v){this.components.push(...v);return this;}
  setEmoji(v){this.props.emoji=v;return this;}
  setDisabled(v){this.props.disabled=v;return this;}
  setURL(v){this.props.url=v;return this;}
}
const build = {
  FileUploadBuilder:Builder, TextInputBuilder:Builder, UserSelectMenuBuilder:Builder,
  ModalBuilder:Builder, LabelBuilder:Builder, ActionRowBuilder:Builder, ButtonBuilder:Builder,
  ButtonStyle:{Secondary:2,Primary:1,Link:5}, TextInputStyle:{Paragraph:2,Short:1},
  MAX_VIDEO_BYTES:50*1024*1024, MAX_IMAGE_BYTES:25*1024*1024,
  detectMediaType(file){
    if (String(file?.contentType||'').startsWith('image/')||/\.(png|jpe?g|webp|gif|avif|bmp)$/i.test(file?.name||'')) return 'image';
    if (String(file?.contentType||'').startsWith('video/')||/\.(mp4|mov|webm|m4v)$/i.test(file?.name||'')) return 'video';
    return null;
  }
};
// Real modal methods: no `.setFileTypes` method in the test builder (like the older installed package).
// Functions declared with let/const in the segment are available only via an appended return.
const quickFunctions = vm.runInNewContext(segment('function simplePublishModal()', 'const KUROGRAM_PUBLISH_DRAFT_TTL_MS') + '\n({simplePublishModal,validateQuickMedia})',build);
const modal = quickFunctions.simplePublishModal();
assert.equal(modal.props.customId,'kurogram_quick_publish_v1');
assert.equal(modal.components.length,4);
assert.equal(modal.components[0].props.child.props.maxValues,5);
assert.equal(modal.components[0].props.child.props.required,true);
assert.equal(modal.components[2].props.child.props.customId,'kurogram_quick_location');
assert.equal(modal.components[3].props.child.props.customId,'kurogram_quick_tags');
assert.equal(quickFunctions.validateQuickMedia([{name:'a.jpg',size:100}]).kind,'post');
assert.equal(quickFunctions.validateQuickMedia([{name:'a.jpg',size:100},{name:'b.png',size:100}]).files.length,2);
assert.equal(quickFunctions.validateQuickMedia([{name:'clip.mp4',size:100}]).kind,'reel');
assert.throws(()=>quickFunctions.validateQuickMedia([]),/entre 1 e 5/);
assert.throws(()=>quickFunctions.validateQuickMedia([{name:'a.exe',size:5}]),/Aceitamos fotos/);
assert.throws(()=>quickFunctions.validateQuickMedia([{name:'clip.mp4',size:100},{name:'a.jpg',size:100}]),/somente 1 vídeo/);
assert.throws(()=>quickFunctions.validateQuickMedia([{name:'a.jpg',size:26*1024*1024}]),/grande/);
assert.throws(()=>quickFunctions.validateQuickMedia([{name:'clip.mp4',size:51*1024*1024}]),/grande/);
assert.match(source,/\.setName\("publicar"\)/);
assert.match(source,/if \(sub === "publicar"\)\s*\{\s*return interaction\.showModal\(simplePublishModal\(\)\)/);
assert.match(source,/getUploadedFiles\('kurogram_quick_media', true\)/);
assert.match(source,/getSelectedUsers\('kurogram_quick_tags', false\)/);
assert.match(source,/extraMedia: kind === 'post'/);

// The older optional draft/modal is retained for backwards compatibility; its builder must never crash.
const moreFn = vm.runInNewContext(segment('function buildPublishMoreModal(draft)', 'function getPostCooldownMinutes(') + '\nbuildPublishMoreModal',build);
const more = moreFn({caption:'Legenda existente',taggedUsers:[{id:'123456789012345678'}]});
assert.equal(more.components.length,3);
assert.equal(more.components[0].props.child.props.maxValues,4);
assert.equal(more.components[0].props.child.props.required,false);
assert.equal(more.components[1].props.child.props.value,'Legenda existente');
assert.equal(more.components[2].props.child.props.defaults[0],'123456789012345678');
assert.match(source,/Em \*\*Mais fotos\*\*, envie somente imagens/);

// Post actions continue to provide `•••` inside the post itself; it opens an ephemeral menu.
const menu = vm.runInNewContext(segment('function buildPostMoreMenu(guildId, post)', '/* =========================================================\n   REFERÊNCIA DA MÍDIA') + '\nbuildPostMoreMenu', {
  ...build,
  messageLink:()=> 'https://discord.com/channels/1/2/3'
});
const menuItems = menu('guild',{id:42,channel_id:'2',message_id:'3'})[0].components;
assert.deepEqual(Array.from(menuItems, item=>item.props.customId||item.props.url),[
  'kurogram_author_42','kurogram_save_42','kurogram_report_42','kurogram_collab_42','https://discord.com/channels/1/2/3'
]);
assert.match(source,/if \(\/\^kurogram_post_more_\\d\+\$\/\.test\(interaction\.customId\)\)/);
assert.match(source,/components: buildPostMoreMenu\(interaction\.guildId, post\),\s*flags: MessageFlags\.Ephemeral/);

// Test live carousel helpers with various attachment configurations, preserving message assets.
const carouselHelpers = vm.runInNewContext(segment('function getPostCarouselSources(', 'function buildPostContainer(') + '\n({getPostCarouselSources,getPostCarouselPage})',{
  kurogramNext:{getPostMedia:()=>[
    {media_url:'https://cdn.discordapp.com/a.jpg',media_type:'image'},
    {media_url:'https://cdn.discordapp.com/b.jpg',media_type:'image'},
    {media_url:'https://cdn.discordapp.com/c.jpg',media_type:'image'}
  ]}
});
const post = {id:42,media_type:'image',image_url:'https://cdn.discordapp.com/a.jpg'};
const attachments = { values:()=>[
  {name:'kurogram-photo-42.jpg'}, {name:'kurogram-photo-42-2.png'}, {name:'kurogram-photo-42-3.jpg'}
]};
const sources = carouselHelpers.getPostCarouselSources('guild',post,{attachments},'attachment://kurogram-photo-42.jpg');
assert.deepEqual(Array.from(sources, x=>x.url),[
  'attachment://kurogram-photo-42.jpg',
  'attachment://kurogram-photo-42-2.png',
  'attachment://kurogram-photo-42-3.jpg'
]);
assert.equal(carouselHelpers.getPostCarouselSources('guild',post,null,'https://cdn.discordapp.com/a.jpg').length,3);
const msg = {components:[{components:[{custom_id:'kurogram_carousel_next_42_1'}]}]};
assert.equal(carouselHelpers.getPostCarouselPage(msg,42),1);
assert.equal(carouselHelpers.getPostCarouselPage(msg,43),0);

const handlerSnippet = segment('    // Navegacao do carrossel de fotos.', '    // Compatibilidade: visualizadores privados');
const handler = vm.runInNewContext(`async function run(interaction) { ${handlerSnippet} return false; } run`, {
  db:{kurogramGetPost:()=>({id:42,user_id:'owner',message_id:'public-42',guild_id:'guild'})},
  kurogramNext:{isPostVisible:()=>true,canViewProfile:()=>true},
  getPostCarouselSources:()=>sources,
  resolveMediaRef:()=>sources[0].url,
  retainedAttachments:m=>[...m.attachments.values()],
  buildPostContainer:(_guild,_post,_ref,page)=>({page}),
  MessageFlags:{Ephemeral:64}
});
function interaction(buttonId, messageId='public-42'){
  const calls=[];
  return {customId:buttonId,guildId:'guild',user:{id:'viewer'},message:{id:messageId,attachments},calls,
    reply:async data=>calls.push(['reply',data]),
    update:async data=>calls.push(['update',data])};
}
// Run async checks in the actual Node event loop.
(async()=>{
  const next = interaction('kurogram_carousel_next_42_0');
  assert.equal(await handler(next),true);
  assert.deepEqual(next.calls.map(c=>c[0]),['update']);
  assert.equal(next.calls[0][1].components[0].page,1);
  assert.equal(next.calls[0][1].attachments.length,3);
  const end = interaction('kurogram_carousel_next_42_2');
  await handler(end);
  assert.equal(end.calls[0][1].components[0].page,2);
  const wrong = interaction('kurogram_carousel_next_42_0','unrelated');
  await handler(wrong);
  assert.deepEqual(wrong.calls.map(c=>c[0]),['reply']);
  assert.equal(wrong.calls[0][1].flags,64);
  assert.match(source,/function getPostCarouselPage\(/);
  assert.match(source,/getPostCarouselPage\(interaction\.message, post\.id\)/);
  assert.match(source,/getPostCarouselPage\(message, post\.id\)/);

  // Actual refresh functions must retain carousel position on likes and external edits.
  const refreshCode = segment('async function refreshInteractionPost(', '/* =========================================================\n   CANAL KUROGRAM');
  const refreshFns = vm.runInNewContext(refreshCode + '\n({refreshInteractionPost,refreshMessagePost})',{
    isComponentsV2Message:()=>true,
    retainedAttachments:m=>[...m.attachments.values()],
    resolveMediaRef:()=>sources[0].url,
    getPostCarouselPage:carouselHelpers.getPostCarouselPage,
    buildPostContainer:(_guild,_post,_media,page)=>({page})
  });
  const pageMessage = {
    attachments,components:[{components:[{custom_id:'kurogram_carousel_next_42_2'}]}],
    edit:async function(payload){this.edited=payload;}
  };
  const refreshInteraction = {guildId:'guild',message:pageMessage,
    update:async data=>data};
  const updatedViaButton = await refreshFns.refreshInteractionPost(refreshInteraction,post);
  assert.equal(updatedViaButton.components[0].page,2,'Curtir não pode zerar a foto atual');
  await refreshFns.refreshMessagePost(pageMessage,'guild',post);
  assert.equal(pageMessage.edited.components[0].page,2,'Edição externa não pode zerar a foto atual');

  // Collaborations use the current central notification flow (not the discontinued DM test).
  assert.match(source,/if \(interaction\.customId\.startsWith\('kurogram_collabmodal_'\)\)/);
  assert.match(source,/kurogramNext\.addCollaborator\(interaction\.guildId,postId,userId\)/);
  assert.match(source,/createNotification\(interaction\.guildId,userId,'collab_invite'/);
  assert.match(source,/\/kurogramplus central → Colaborações/);
  assert.match(plus,/kg2:collabs/);
  assert.match(store,/function addCollaborator\(/);
  assert.match(store,/function acceptCollaborator\(/);
  assert.match(store,/function declineCollaborator\(/);
  assert.match(index,/kurogram-next\/worker/);
  console.log('✅ Kurogram atual: publicação, modal, mídia, carrossel, menu privado, colaborações e compatibilidade legada.');
})().catch(error=>{console.error(error);process.exitCode=1;});
