'use strict';
const {SlashCommandBuilder,EmbedBuilder,ModalBuilder,ActionRowBuilder,TextInputBuilder,TextInputStyle,MessageFlags} = require('discord.js');
const news=require('../systems/web/community-suite-db');
const {applyModuleAppearance}=require('../utils/module-appearance');
const data=new SlashCommandBuilder().setName('jornalismo').setDescription('Leia e envie matérias para o jornal do servidor.')
 .addSubcommand(s=>s.setName('ultimas').setDescription('Veja as últimas matérias publicadas.'))
 .addSubcommand(s=>s.setName('ler').setDescription('Leia uma matéria publicada.').addIntegerOption(o=>o.setName('id').setDescription('Número da matéria').setRequired(true).setMinValue(1)))
 .addSubcommand(s=>s.setName('escrever').setDescription('Escreva uma matéria para a revisão da Staff.'));
function embed(guildId,item){const e=new EmbedBuilder().setTitle(`📰 ${item.title}`)
 .setDescription([item.subtitle,item.body.slice(0,3500)].filter(Boolean).join('\n\n'))
 .addFields({name:'Categoria',value:item.category,inline:true},{name:'Autor',value:`<@${item.author_id}>`,inline:true});
 applyModuleAppearance(e,guildId,'journalism');
 if(/^https:\/\//i.test(item.cover_url||''))e.setImage(item.cover_url);
 return e;}
async function execute(i){
 const sub=i.options.getSubcommand();
 if(sub==='escrever'){
  const modal=new ModalBuilder().setCustomId('journalism:submit').setTitle('Nexora News • Escrever matéria');
  for(const [id,label,style,max,required] of [
   ['title','Título',TextInputStyle.Short,160,true],['subtitle','Subtítulo',TextInputStyle.Short,260,false],
   ['body','Texto da matéria (mínimo 30 caracteres)',TextInputStyle.Paragraph,4000,true],['cover','URL HTTPS da capa (opcional)',TextInputStyle.Short,1000,false]]){
    modal.addComponents(new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId(id).setLabel(label).setStyle(style).setMaxLength(max).setRequired(required)));
  }
  return i.showModal(modal);
 }
 if(sub==='ler'){
  const id=i.options.getInteger('id');const a=news.article(i.guildId,id);
  if(!a||a.status!=='published')return i.reply({content:'Matéria não publicada ou não encontrada.',flags:MessageFlags.Ephemeral});
  return i.reply({embeds:[embed(i.guildId,a)]});
 }
 const rows=news.articles(i.guildId,'published',8);
 const e=new EmbedBuilder().setTitle('📰 Nexora News • Últimas matérias').setDescription(rows.length?rows.map(a=>`**#${a.id} · ${a.title}**\n${a.category} · <@${a.author_id}>`).join('\n\n'):'Ainda não existem notícias publicadas.');
 applyModuleAppearance(e,i.guildId,'journalism');return i.reply({embeds:[e]});
}
async function handleModal(i){if(i.customId!=='journalism:submit')return false;
 try{
  const a=news.createArticle(i.guildId,i.user.id,{title:i.fields.getTextInputValue('title'),subtitle:i.fields.getTextInputValue('subtitle'),body:i.fields.getTextInputValue('body'),coverUrl:i.fields.getTextInputValue('cover'),category:'Notícia'});
  news.articleStatus(i.guildId,a.id,i.user.id,'submit');
  await i.reply({content:`📰 **Matéria #${a.id} enviada para revisão!** A Staff poderá aprovar, devolver para ajustes ou publicar pela Dashboard.`,flags:MessageFlags.Ephemeral});
 }catch(e){await i.reply({content:`❌ ${String(e.message).slice(0,1500)}`,flags:MessageFlags.Ephemeral});}
 return true;}
module.exports={data,execute,handleModal};
