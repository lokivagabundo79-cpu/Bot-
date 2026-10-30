const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const src = fs.readFileSync(path.join(__dirname, '../commands/kurogram.js'),'utf8');
const b = src.indexOf('function simplePublishModal()');
const e = src.indexOf('function getPostCooldownMinutes(',b);
assert(b>=0&&e>b,'Quick publish não encontrado');
class Builder {
 constructor(){this.props={};this.components=[];}
 setCustomId(v){this.props.customId=v;return this}
 setTitle(v){this.props.title=v;return this}
 setLabel(v){this.props.label=v;return this}
 setDescription(v){this.props.description=v;return this}
 setStyle(v){this.props.style=v;return this}
 setMaxLength(v){this.props.maxLength=v;return this}
 setMinValues(v){this.props.minValues=v;return this}
 setMaxValues(v){this.props.maxValues=v;return this}
 setRequired(v){this.props.required=v;return this}
 setPlaceholder(v){this.props.placeholder=v;return this}
 setFileUploadComponent(v){this.props.child=v;return this}
 setTextInputComponent(v){this.props.child=v;return this}
 setUserSelectMenuComponent(v){this.props.child=v;return this}
 addLabelComponents(...v){this.components.push(...v);return this}
}
const fn=vm.runInNewContext(src.slice(b,e)+'\n({simplePublishModal,validateQuickMedia})',{
  FileUploadBuilder:Builder,TextInputBuilder:Builder,UserSelectMenuBuilder:Builder,
  ModalBuilder:Builder,LabelBuilder:Builder,TextInputStyle:{Paragraph:2,Short:1},
  MAX_VIDEO_BYTES:50*1024*1024,MAX_IMAGE_BYTES:25*1024*1024,
  detectMediaType:({name})=>/\.mp4$/.test(name)?'video':/\.(jpg|png)$/.test(name)?'image':null
});
const modal=fn.simplePublishModal();
assert.equal(modal.components.length,4);
assert.equal(modal.components[0].props.child.props.maxValues,5);
assert.equal(modal.components[0].props.child.props.minValues,1);
assert.equal(modal.components[0].props.child.props.required,true);
assert(!src.includes('.setFileTypes('),'Não chamar método ausente em @discordjs/builders 1.14.1');
assert.equal(fn.validateQuickMedia([{name:'photo1.jpg',size:123}]).kind,'post');
assert.equal(fn.validateQuickMedia([{name:'1.jpg',size:123},{name:'2.png',size:123}]).files.length,2);
assert.equal(fn.validateQuickMedia([{name:'a.mp4',size:123}]).kind,'reel');
assert.throws(()=>fn.validateQuickMedia([{name:'a.mp4',size:1},{name:'b.png',size:1}]),/somente 1 vídeo/);
assert.throws(()=>fn.validateQuickMedia([{name:'a.exe',size:1}]),/Aceitamos fotos/);
assert.throws(()=>fn.validateQuickMedia([{name:'a.mp4',size:55*1024*1024}]),/grande/);
assert(src.includes('if (sub === "publicar-avancado") {'));
assert(src.includes('return interaction.showModal(simplePublishModal());'));
assert(src.includes('if (sub === "publicar") {'));
assert(src.includes('validateQuickMedia(files)'));
assert(src.includes('interaction.options.getAttachment(`midia${number}`'));
assert(src.includes('interaction.options.getString("legenda")'));

assert(src.includes('await interaction.deferReply({ flags: MessageFlags.Ephemeral });'));
assert(src.includes("getUploadedFiles('kurogram_quick_media', true)"));
assert(src.includes("getSelectedUsers('kurogram_quick_tags', false)"));
assert(src.includes('extraMedia: kind === \'post\''));
assert(!src.includes('kurogram_pub_choose_post'));
const first=src.indexOf('.setName("publicar")');
const last=src.indexOf('POSTAR REEL',first);
assert(first>0&&last>first);
const segment=src.slice(first,last);
assert.equal((segment.match(/\.addAttachmentOption\(/g)||[]).length,5);
assert.equal((segment.match(/\.addStringOption\(/g)||[]).length,1);
assert(segment.includes('.setName("publicar-avancado")'));
assert(!segment.includes('.addUserOption('));
console.log('✅ Kurogram: publicação direta com 1 a 5 mídias, Reel, legenda; modo avançado preservado.');
