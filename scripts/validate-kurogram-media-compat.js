'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../commands/kurogram.js'), 'utf8');
const start = source.indexOf('function getPublishMediaAttachments(interaction) {');
const end = source.indexOf('/* =========================================================\n   DISCORD CDN', start);
assert(start >= 0 && end > start, 'Compatibilidade de mídias não encontrada');
const { getPublishMediaAttachments, getPublishCaption } = vm.runInNewContext(
  source.slice(start, end) + '\n({ getPublishMediaAttachments, getPublishCaption })'
);
const attach = (name, id = name) => ({ id, name, url: `https://cdn.discordapp.com/${id}`, size: 300 });
function interaction(registered = {}, data = [], resolvedAttachments = new Map()) {
  return {
    options: {
      getAttachment: (name, required) => {
        assert.equal(required, false, 'Nenhum anexo deve ser obrigatório no resolver');
        if (!(name in registered)) throw new Error(`Required option "${name}" not found.`);
        return registered[name];
      },
      getString: name => {
        if (name !== 'legenda') throw new Error(`Required option "${name}" not found.`);
        return '  descrição  ';
      },
      data,
      resolved: { attachments: resolvedAttachments }
    }
  };
}
const modern = interaction({midia1: attach('1.jpg'), midia2: attach('2.jpg'), midia3:null});
assert.equal(getPublishMediaAttachments(modern).length, 2);
assert.equal(getPublishCaption(modern), 'descrição');
const old = interaction({midia:attach('old.jpg')});
assert.equal(getPublishMediaAttachments(old)[0].name, 'old.jpg');
const raw = interaction({}, [{name:'publicar',options:[
  {name:'imagem',type:11,value:'a'},
  {name:'midia2',type:11,value:'b'}
]}],new Map([['a',attach('fallback1.jpg')], ['b',attach('fallback2.jpg')]]));
assert.deepEqual(Array.from(getPublishMediaAttachments(raw),x=>x.name), ['fallback1.jpg','fallback2.jpg']);
const missing = interaction({});
assert.equal(getPublishMediaAttachments(missing).length,0);
const five = interaction(Object.fromEntries([1,2,3,4,5].map(i=>[`midia${i}`,attach(`pic${i}.jpg`)])));
assert.equal(getPublishMediaAttachments(five).length,5);
const duplicate = interaction({midia1:attach('one.jpg','same'),midia2:attach('one.jpg','same')});
assert.equal(getPublishMediaAttachments(duplicate).length,1);
assert(source.includes('if (!files.length) {'), 'Erro amigável deve existir');
assert(!source.includes('getAttachment(`midia${number}`, number === 1)'), 'Não exigir mídia fora do try');
console.log('✅ Compatibilidade: schema atual/antigo, raw options, 5 fotos, sem anexos e duplicatas.');

// Executa o handler real isoladamente: a versão antiga deve mostrar orientação
// sem deixar a interação estourar o erro genérico do bot.
const handlerStart = source.indexOf('    if (sub === "publicar") {');
const handlerEnd = source.indexOf('    // Recursos menos usados continuam disponíveis', handlerStart);
assert(handlerStart >= 0 && handlerEnd > handlerStart, 'Handler /publicar não encontrado');
const edits = [];
let published = null;
const handle = vm.runInNewContext(
  `async function run(interaction) { const sub = "publicar"; ${source.slice(handlerStart, handlerEnd)} } run`,
  {
    MessageFlags:{Ephemeral:64},
    getPublishMediaAttachments,
    getPublishCaption,
    validateQuickMedia: files => ({kind: /\.mp4$/i.test(files[0]?.name) ? 'reel' : 'post'}),
    publishPost: async (_interaction, data) => {
      published = data;
      return {message:{id:'message-id',channelId:'channel-id'},post:{id:999}};
    },
    messageLink: () => 'https://discord.com/channels/1/2/3',
    downloadVideo: async () => Buffer.from('video'),
    console
  }
);
function makeReply(raw) {
  let deferred = false;
  return {...raw, user:{id:'user-id'},guildId:'guild-id',
    deferReply:async () => { deferred = true; },
    editReply:async data => { assert(deferred, 'Resposta não foi deferida'); edits.push(data.content); }
  };
}
(async () => {
  edits.length = 0;
  await handle(makeReply(missing));
  assert.match(edits[0], /Nenhuma mídia recebida/);
  edits.length = 0;
  await handle(makeReply(modern));
  assert.match(edits[0], /Carrossel publicado/);
  assert.equal(published.extraMedia.length,1);
  edits.length = 0;
  await handle(makeReply(interaction({midia1:attach('video.mp4')})));
  assert.match(edits[0], /Reel publicado/);
  assert.equal(published.mediaType,'video');
  console.log('✅ Handler: ausência de mídia, carrossel e Reel respondem sem erro de option resolver.');
})().catch(error=>{console.error(error);process.exitCode=1;});
