const { Events } = require('discord.js');
const db = require('./database');
const { isModuleEnabled } = require('../../utils/guild-customization');

function randomBetween(min,max){return Math.floor(Math.random()*(max-min+1))+min;}
function registerCommunitySystem(client){
  client.on(Events.MessageCreate, async message => {
    if(!message?.guildId || message.author?.bot) return;
    if(!isModuleEnabled(message.guildId,'community')) return;
    const cfg=db.settings(message.guildId); if(!cfg.xpEnabled) return;
    const profile=db.getProfile(message.guildId,message.author.id);
    const now=Date.now();
    if(profile.lastXpAt && now-profile.lastXpAt<cfg.xpCooldownSeconds*1000) return;
    const result=db.addMessageXp(message.guildId,message.author.id,randomBetween(cfg.xpMin,cfg.xpMax));
    if(result.leveledUp){
      await message.channel.send({content:`🎉 <@${message.author.id}> chegou ao **nível ${result.after.level}**!`}).catch(()=>null);
    }
  });
}
module.exports={registerCommunitySystem};
