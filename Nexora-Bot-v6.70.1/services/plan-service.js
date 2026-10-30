const { getGuildConfig } = require("../utils/guild-customization");

const PLAN_ORDER = Object.freeze({ free: 0, premium: 1, enterprise: 2 });

// V5 apenas prepara a arquitetura comercial. Nenhum recurso existente é
// bloqueado por plano nesta versão.
const FEATURE_RULES = Object.freeze({});

function getGuildPlan(guildId) {
  const cfg = getGuildConfig(guildId);
  const plan = String(cfg.product?.plan || "free").toLowerCase();
  return Object.prototype.hasOwnProperty.call(PLAN_ORDER, plan) ? plan : "free";
}

function hasFeature(guildId, feature) {
  const minimumPlan = FEATURE_RULES[feature];
  if (!minimumPlan) return true;
  return PLAN_ORDER[getGuildPlan(guildId)] >= PLAN_ORDER[minimumPlan];
}

function describePlan(guildId) {
  const plan = getGuildPlan(guildId);
  return {
    id: plan,
    label: plan === "enterprise" ? "Enterprise" : plan === "premium" ? "Premium" : "Free",
    restrictionsEnabled: Object.keys(FEATURE_RULES).length > 0
  };
}

module.exports = { PLAN_ORDER, FEATURE_RULES, getGuildPlan, hasFeature, describePlan };
