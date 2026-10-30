// Compatibilidade com versões antigas. O sistema universal de inatividade
// foi substituído pelo Nexora Activity Monitor em systems/activity.
const service = require('./activity/service');
module.exports = {
  registerInactivitySystem: service.registerActivitySystem,
  checkAllGuilds: service.checkAllGuilds
};
