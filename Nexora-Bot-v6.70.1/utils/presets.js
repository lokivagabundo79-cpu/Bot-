const { updateGuildConfig } = require("./guild-customization");

const PRESETS = Object.freeze({
  school: {
    name: "School RP",
    description: "Escola, alunos, pontos, missões, clubes e sistemas sociais.",
    patch: {
      identity: { schoolName: "Academia" },
      labels: {
        academicPoints: "Pontos de Aluno",
        delinquentPoints: "Pontos de Delinquente",
        currency: "¥",
        territories: "Territórios",
        gangs: "Gangues",
        clubs: "Clubes",
        classes: "Turmas"
      },
      modules: { social: true, microblog: true, match: true, missions: true, points: true, economy: true, business: true, territories: true, gangs: true, clubs: true, classes: true, medical: true, police: true, events: true, characters: true }
    }
  },
  city: {
    name: "City RP",
    description: "Cidade, economia, empresas, polícia, propriedades e organizações.",
    patch: {
      identity: { schoolName: "Cidade" },
      labels: {
        academicPoints: "Reputação",
        delinquentPoints: "Notoriedade",
        currency: "$",
        territories: "Propriedades",
        gangs: "Facções",
        clubs: "Organizações",
        classes: "Distritos"
      },
      modules: { social: true, microblog: true, match: true, missions: true, points: true, economy: true, business: true, territories: true, gangs: true, clubs: false, classes: false, medical: true, police: true, events: true, characters: true }
    }
  },
  community: {
    name: "Community",
    description: "Comunidade, perfis sociais, economia, moderação e eventos.",
    patch: {
      identity: { schoolName: "Comunidade" },
      labels: { academicPoints: "Pontos", delinquentPoints: "Reputação", currency: "🪙" },
      modules: { community: true, automations: true, social: true, microblog: true, match: true, missions: false, points: false, economy: false, business: false, territories: false, gangs: false, clubs: false, classes: false, medical: false, police: false, giveaways: true, events: true, suggestions: true, warnings: true, approvals: false, reputation: false, characters: false, tickets: true, security: true }
    }
  },
  store: {
    name: "Loja / Vendas",
    description: "Catálogo, estoque, cupons, pedidos, atendimento e automações.",
    patch: {
      identity: { schoolName: "Loja" },
      labels: { currency: "R$" },
      modules: { commerce: true, automations: true, tickets: true, suggestions: true, security: true }
    }
  },
  gaming: {
    name: "Gaming / Clã",
    description: "Níveis, ranking, times, eventos, sorteios e atendimento.",
    patch: {
      identity: { schoolName: "Comunidade Gamer" },
      modules: { community: true, automations: true, teams: true, events: true, giveaways: true, tickets: true, security: true }
    }
  },
  business_server: {
    name: "Empresa / Equipe",
    description: "Atendimento, automações, eventos, segurança e vendas.",
    patch: {
      identity: { schoolName: "Empresa" },
      modules: { commerce: true, automations: true, tickets: true, events: true, security: true }
    }
  },
  custom: {
    name: "Custom",
    description: "Mantém os módulos atuais e abre a configuração manual.",
    patch: {}
  }
});

function applyPreset(guildId, presetKey) {
  const preset = PRESETS[presetKey];
  if (!preset) throw new Error("Preset inválido.");

  const moduleOptIn = {};
  for (const [key, value] of Object.entries(preset.patch?.modules || {})) {
    moduleOptIn[key] = value === true;
  }

  return updateGuildConfig(guildId, {
    ...preset.patch,
    ...(Object.keys(moduleOptIn).length ? { moduleOptIn } : {})
  });
}

module.exports = { PRESETS, applyPreset };
