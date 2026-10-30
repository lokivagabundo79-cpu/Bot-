const next = require('./database');

let timer = null;
let running = false;
let lastEntitySync = 0;

function slug(value, fallback='perfil') {
  const out = String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9_]+/g,'_').replace(/^_+|_+$/g,'').slice(0,30);
  return out || fallback;
}

function syncEntitiesForGuild(guildId) {
  const db = next.db;
  const gid = String(guildId);
  const tables = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(r=>r.name));
  let synced = 0;

  if (tables.has('rp_clubs')) {
    const clubs = db.prepare(`SELECT * FROM rp_clubs WHERE guild_id=? ORDER BY name COLLATE NOCASE`).all(gid);
    for (const club of clubs) {
      const entity = next.upsertEntity(gid, {
        type:'club', key:String(club.id), name:club.name,
        username:slug(club.slug || club.name, `clube_${club.id}`),
        description:'Perfil oficial do clube.', logoUrl:'', bannerUrl:''
      });
      if (club.created_by) next.addEntityMember(gid, entity.id, club.created_by, 'criador', true);
      if (tables.has('club_proposals')) {
        const proposal = db.prepare(`SELECT author_user_id, logo_url, proposal FROM club_proposals WHERE guild_id=? AND status='APROVADA' AND LOWER(club_name)=LOWER(?) ORDER BY reviewed_at DESC LIMIT 1`).get(gid, club.name);
        if (proposal) {
          next.upsertEntity(gid, { type:'club', key:String(club.id), name:club.name, username:slug(club.slug || club.name, `clube_${club.id}`), description:proposal.proposal || 'Perfil oficial do clube.', logoUrl:proposal.logo_url || '', bannerUrl:'' });
          if (proposal.author_user_id) next.addEntityMember(gid, entity.id, proposal.author_user_id, 'lider', true);
        }
      }
      synced++;
    }
  }

  if (tables.has('nexora_organizations')) {
    const orgs = db.prepare(`SELECT * FROM nexora_organizations WHERE guild_id=? AND status!='archived' ORDER BY name COLLATE NOCASE`).all(gid);
    for (const org of orgs) {
      const entity = next.upsertEntity(gid, {
        type:'organization', key:String(org.id), name:org.name,
        username:slug(org.tag || org.name, `org_${org.id}`), description:org.description || org.lore || 'Perfil oficial da organização.',
        logoUrl:org.logo_url || '', bannerUrl:org.banner_url || org.gif_url || ''
      });
      for (const [uid,role] of [[org.leader_id,'lider'],[org.co_leader_id,'vice'],[org.advisor_id,'orientador']]) {
        if (uid) next.addEntityMember(gid, entity.id, uid, role, true);
      }
      if (tables.has('nexora_organization_members')) {
        const members = db.prepare(`SELECT user_id, role_id FROM nexora_organization_members WHERE guild_id=? AND organization_id=? AND status='active' LIMIT 500`).all(gid, org.id);
        for (const member of members) next.addEntityMember(gid, entity.id, member.user_id, 'membro', false);
      }
      synced++;
    }
  }
  return synced;
}

async function publishDue(client) {
  const kurogram = require('../../commands/kurogram');
  for (const item of next.dueScheduled(25)) {
    try {
      const guild = client.guilds.cache.get(String(item.guild_id)) || await client.guilds.fetch(String(item.guild_id)).catch(()=>null);
      if (!guild) throw new Error('Servidor indisponível.');
      const user = await client.users.fetch(String(item.user_id)).catch(()=>null);
      if (!user) throw new Error('Autor indisponível.');
      const result = await kurogram.helpers.publishPost({ guildId:guild.id, client, channelId:null, memberPermissions:null }, {
        owner:user, mediaUrl:item.media_url, mediaType:item.media_type || 'photo', caption:item.caption || '', taggedUsers:[], skipCooldown:true
      });
      next.markSchedule(item.id, 'published', result?.post?.id || result?.id || null);
      try {
        const db = require('../../database');
        db.kurogramCreateNotification?.(guild.id, user.id, 'scheduled_post', { postId:result?.post?.id || null, text:'Sua publicação agendada foi publicada.' });
      } catch {}
    } catch (error) {
      next.markSchedule(item.id, 'failed', null, String(error?.message || error).slice(0,500));
    }
  }
}

async function tick(client) {
  if (running) return;
  running = true;
  try {
    await publishDue(client);
    next.db.prepare(`DELETE FROM kurogram_notes WHERE expires_at<=?`).run(Date.now());
    if (Date.now() - lastEntitySync > 10 * 60 * 1000) {
      for (const guild of client.guilds.cache.values()) {
        try { syncEntitiesForGuild(guild.id); } catch (error) { console.warn(`Kurogram 3.0: falha ao sincronizar entidades em ${guild.id}:`, error.message); }
      }
      lastEntitySync = Date.now();
    }
  } finally { running = false; }
}

function startWorker(client) {
  if (timer) return timer;
  tick(client).catch(error=>console.error('Kurogram 3.0 worker:', error));
  timer = setInterval(()=>tick(client).catch(error=>console.error('Kurogram 3.0 worker:', error)), 60_000);
  timer.unref?.();
  return timer;
}

module.exports = { startWorker, tick, syncEntitiesForGuild };
