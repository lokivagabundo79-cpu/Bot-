const DEFAULT_DM_MAX_RECIPIENTS = 100;
const HARD_DM_MAX_RECIPIENTS = 500;
const DM_SEND_INTERVAL_MS = 750;

function configuredDmMaxRecipients() {
  const raw = Number.parseInt(process.env.NEXORA_DM_MAX_RECIPIENTS || '', 10);
  if (!Number.isFinite(raw) || raw <= 0) return DEFAULT_DM_MAX_RECIPIENTS;
  return Math.max(1, Math.min(HARD_DM_MAX_RECIPIENTS, raw));
}

async function fetchRoleRecipients(guild, roleId) {
  // O fetch completo evita depender de um cache parcial de membros.
  // O cliente Nexora já declara GatewayIntentBits.GuildMembers.
  const members = await guild.members.fetch();
  const matchingMembers = [...members.values()].filter(member => member.roles.cache.has(String(roleId)));
  const botsIgnored = matchingMembers.filter(member => member.user.bot).length;
  const recipientIds = [...new Set(
    matchingMembers
      .filter(member => !member.user.bot)
      .map(member => String(member.id))
  )];

  return { recipientIds, botsIgnored };
}

async function sendDirectMessage(user, message) {
  if (!user || typeof user.send !== 'function') {
    throw new TypeError('Destinatário de DM inválido.');
  }
  return user.send({
    content: String(message),
    // Conteúdo da DM não deve executar menções em massa ou menções inesperadas.
    allowedMentions: { parse: [] }
  });
}

function isDmUnavailable(error) {
  return Number(error?.code) === 50007;
}

function wait(milliseconds) {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}

async function sendRoleBatch({ guild, roleId, recipientIds, message, onProgress }) {
  const result = {
    sent: 0,
    dmUnavailable: 0,
    otherFailures: 0,
    notEligible: 0,
    processed: 0
  };

  for (let index = 0; index < recipientIds.length; index += 1) {
    const userId = String(recipientIds[index]);
    let member = guild?.members?.cache?.get(userId) || null;
    if (!member) member = await guild.members.fetch(userId).catch(() => null);

    if (!member || member.user?.bot || !member.roles?.cache?.has(String(roleId))) {
      result.notEligible += 1;
      result.processed += 1;
    } else {
      try {
        await sendDirectMessage(member.user, message);
        result.sent += 1;
      } catch (error) {
        if (isDmUnavailable(error)) result.dmUnavailable += 1;
        else {
          result.otherFailures += 1;
          console.warn(`[mensagem] Falha de DM para membro ${userId}:`, error?.message || error);
        }
      }
      result.processed += 1;
    }

    if (result.processed % 10 === 0 && result.processed < recipientIds.length && typeof onProgress === 'function') {
      await Promise.resolve(onProgress({ ...result, total: recipientIds.length })).catch(() => null);
    }

    // Processamento sequencial com intervalo conservador. O REST do discord.js
    // também aplica os rate limits oficiais da API do Discord.
    if (index < recipientIds.length - 1) await wait(DM_SEND_INTERVAL_MS);
  }

  return result;
}

module.exports = {
  DEFAULT_DM_MAX_RECIPIENTS,
  HARD_DM_MAX_RECIPIENTS,
  configuredDmMaxRecipients,
  fetchRoleRecipients,
  sendDirectMessage,
  isDmUnavailable,
  sendRoleBatch
};
