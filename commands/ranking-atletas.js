'use strict';
const {SlashCommandBuilder,EmbedBuilder,MessageFlags}=require('discord.js');
const sports=require('../systems/web/community-suite-db');
const {applyModuleAppearance}=require('../utils/module-appearance');
const data=new SlashCommandBuilder().setName('ranking-atletas').setDescription('Ranking esportivo por modalidade e temporada.')
 .addSubcommand(s=>s.setName('geral').setDescription('Top 15 da temporada atual.'))
 .addSubcommand(s=>s.setName('modalidade').setDescription('Top 15 por modalidade.').addStringOption(o=>o.setName('esporte').setDescription('Ex.: basquete').setMinLength(2).setMaxLength(50).setRequired(true)))
 .addSubcommand(s=>s.setName('perfil').setDescription('Estatísticas de um atleta.').addUserOption(o=>o.setName('atleta').setDescription('Jogador').setRequired(true)));
async function execute(i){
 const kind=i.options.getSubcommand(),season=sports.activeSeason(i.guildId),sport=kind==='modalidade'?i.options.getString('esporte').toLowerCase():'';
 let rows=sports.leaderboard(i.guildId,sport);
 if(kind==='perfil'){
  const u=i.options.getUser('atleta');rows=rows.filter(x=>x.user_id===u.id);
  if(!rows.length)return i.reply({content:'Este atleta ainda não foi cadastrado no ranking.',flags:MessageFlags.Ephemeral});
 }
 const shown=rows.slice(0,kind==='perfil'?8:15);
 const description=shown.length?shown.map((x,index)=>`${kind==='perfil'?'🏅':['🥇','🥈','🥉'][index]||`#${index+1}`} **${x.display_name}** · ${x.sport}\n**${x.points} pts** · ${x.wins} vitórias · ${x.mvps} MVPs`).join('\n\n'):'Nenhum atleta registrado nesta modalidade.';
 const embed=new EmbedBuilder().setTitle(`🏆 Ranking de Atletas • ${season.name}`).setDescription(description);
 applyModuleAppearance(embed,i.guildId,'sports');return i.reply({embeds:[embed]});
}
module.exports={data,execute};
