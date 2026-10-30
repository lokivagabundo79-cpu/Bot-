const { brandText } = require("./guild-customization");

async function sendDecisionDM(user, approved, reason, guildId = null) {
  const message = approved
    ? [
        "〔 GAKURAN RP 〕",
        "",
        "🟢 **FICHA APROVADA**",
        "",
        "Sua ficha foi analisada pela Staff e foi aprovada.",
        "Você já pode participar do RP normalmente.",
        "",
        "Boa sorte e bom RP! 🎌"
      ].join("\n")
    : [
        "〔 GAKURAN RP 〕",
        "",
        "🔴 **FICHA REPROVADA**",
        "",
        "Sua ficha foi analisada pela Staff, porém não foi aprovada.",
        "",
        `📝 **Motivo:** ${reason}`,
        "",
        "Corrija os pontos indicados e envie sua ficha novamente."
      ].join("\n");

  try {
    await user.send(
      guildId ? brandText(guildId, message) : message
    );
    return true;
  } catch {
    return false;
  }
}

module.exports = { sendDecisionDM };
