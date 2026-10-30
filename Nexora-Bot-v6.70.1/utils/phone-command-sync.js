"use strict";

const { getConfiguredCommandName } = require('./guild-customization');

/**
 * Confere e registra SOMENTE o comando do Nexora Phone nessa guild.
 * Não usa PUT em massa e nunca deleta/recria outros slash commands.
 */
async function ensurePhoneCommandForGuild(guild, command) {
  if (!guild?.id || !guild?.commands || !command?.data?.toJSON) {
    throw new Error('Guild ou módulo /celular indisponível.');
  }

  const payload = command.data.toJSON();
  const configuredName = getConfiguredCommandName(guild.id, 'celular');
  payload.name = configuredName || 'celular';

  const commands = await guild.commands.fetch();
  const existing = commands.find(item => item.name === payload.name && item.type === 1);
  if (existing) {
    // Um registro existente já torna o comando visível. O sync geral
    // continua responsável por atualizar metadados se necessário.
    return { name: payload.name, status: 'já registrado', id: existing.id };
  }

  const created = await guild.commands.create(payload);
  if (!created?.id) throw new Error('Discord não confirmou criação do /celular.');
  const verified = await guild.commands.fetch(created.id);
  if (!verified || verified.name !== payload.name) {
    throw new Error('Discord não confirmou o nome do comando após o registro.');
  }
  return { name: payload.name, status: 'registrado com sucesso', id: verified.id };
}

module.exports = { ensurePhoneCommandForGuild };
