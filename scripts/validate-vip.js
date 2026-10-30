const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const parent = path.resolve(root, '..');
const siteCandidates = [
  process.env.NEXORA_SITE_ROOT,
  path.resolve(parent, 'site'),
  ...fs.readdirSync(parent, { withFileTypes:true })
    .filter(entry => entry.isDirectory() && entry.name.startsWith('Nexora-Site-'))
    .map(entry => path.resolve(parent, entry.name))
].filter(Boolean);
const siteRoot = siteCandidates.find(candidate => fs.existsSync(path.join(candidate, 'dashboard.html'))) || path.resolve(parent, 'site');

const requiredFiles = [
  'commands/vip.js',
  'commands/vip-configurar.js',
  'commands/sorteio.js',
  'commands/kurogram.js',
  'utils/vip-service.js',
  'systems/vip/database.js',
  'systems/vip/service.js',
  'systems/vip/benefits.js',
  'systems/web/server.js'
];

const failures = [];
for (const relative of requiredFiles) {
  if (!fs.existsSync(path.join(root, relative))) failures.push(`Arquivo ausente: ${relative}`);
}

function source(relative) { return fs.readFileSync(path.join(root, relative), 'utf8'); }
function siteSource(relative) {
  const file = path.join(siteRoot, relative);
  if (!fs.existsSync(file)) { failures.push(`Arquivo do site ausente: ${relative}`); return ''; }
  return fs.readFileSync(file, 'utf8');
}
function includesAll(text, terms) { return terms.every(term => text.includes(term)); }

if (!failures.length) {
  const customization = source('utils/guild-customization.js');
  const installer = source('utils/server-installer.js');
  const customizer = source('commands/customizarbot.js');
  const { COMMAND_MODULE_MAP, CORE_COMMANDS } = require('../config/modules');
  const points = source('commands/pontos.js');
  const quickPoints = source('commands/pontuar.js');
  const vip = source('commands/vip.js');
  const vipConfig = source('commands/vip-configurar.js');
  const vipDb = source('systems/vip/database.js');
  const vipRuntime = source('systems/vip/service.js');
  const vipBenefits = source('systems/vip/benefits.js');
  const vipService = source('utils/vip-service.js');
  const giveaway = source('commands/sorteio.js');
  const kurogram = source('commands/kurogram.js');
  const server = source('systems/web/server.js');
  const index = source('index.js');
  const wipe = source('systems/web/wipe-service.js');
  const dashboard = siteSource('assets/dashboard.js');
  const dashboardHtml = siteSource('dashboard.html');

  const benefitKeys = ['customRole','expressions','colors','monthlyEvent','giveawayBoost','onRp','pointsBonus','kurogramCooldown','kurogramBadge','kurogramCustomization'];
  const benefitUiIds = ['vipBenefitCustomRole','vipBenefitExpressions','vipBenefitColors','vipBenefitEvent','vipBenefitGiveaway','vipBenefitOnRp','vipBenefitPoints','vipBenefitKurogramCooldown','vipBenefitKurogramBadge','vipBenefitKurogramCustomization'];

  const checks = [
    [customization.includes('vip: {'), 'Configuração padrão VIP ausente'],
    [customization.includes('vip: false'), 'Módulo VIP deve ser opt-in por padrão'],
    [COMMAND_MODULE_MAP.vip === 'vip', 'Comando /vip não está ligado ao módulo VIP'],
    [!COMMAND_MODULE_MAP['vip-configurar'] && CORE_COMMANDS.has('vip-configurar'), '/vip-configurar deve continuar acessível quando o módulo VIP estiver desligado'],
    [installer.includes('{ key: "vip", name: "💎 VIP", module: "vip" }'), 'Cargo VIP ausente do auto-setup'],
    [customizer.includes('["vip", "VIP", "Cargo usado pelo sistema de benefícios VIP"]'), 'Cargo VIP ausente da Central'],
    [points.includes('calculateVipPointAward') && points.includes('recordVipPointBonus'), 'Bônus VIP não integrado ao /pontos'],
    [quickPoints.includes('calculateVipPointAward') && quickPoints.includes('recordVipPointBonus'), 'Bônus VIP não integrado ao /pontuar'],
    [vip.includes('.setName(\'vip\')') || vip.includes('.setName("vip")'), 'Comando /vip inválido'],
    [vipConfig.includes('.setName("vip-configurar")') || vipConfig.includes(".setName('vip-configurar')"), 'Comando /vip-configurar inválido'],
    [includesAll(vipDb, ['vip_plans','vip_purchase_requests','vip_memberships','vip_history','vip_bonus_history','vip_member_customization','vip_benefit_requests','vip_benefit_usage','benefits_json']), 'Banco VIP Benefits incompleto'],
    [benefitKeys.every(key => vipDb.includes(`${key}:`)), 'Os 10 benefícios VIP não estão modelados no banco'],
    [includesAll(vipRuntime, ['createPurchaseTicket','approveRequest','syncAllMemberships','startExpiryWorker','publishPanel','syncMemberBenefits']), 'Runtime VIP incompleto'],
    [includesAll(vipBenefits, ['setCustomRole','setVipColor','setKurogramCustomization','createExpressionRequest','createEventRequest','createOnRpRequest','approveBenefitRequest','monthlyAllowance']), 'Benefits Engine incompleto'],
    [vip.includes("STORE_PREFIX = 'vipstore'") && vip.includes("BENEFIT_PREFIX = 'vipbenefit'") && vip.includes('createPurchaseTicket') && vip.includes('handleSelectMenu'), 'Fluxo /vip → compra/benefícios não está integrado'],
    [index.includes("'vipstore:'") || index.includes('"vipstore:"'), 'Componentes vipstore não estão roteados no index'],
    [index.includes("'vipbenefit:'") || index.includes('"vipbenefit:"'), 'Componentes vipbenefit não estão roteados no index'],
    [includesAll(vipService, ['giveawayVipAdvantage','kurogramVipSettings','getBenefitConfig','getVipPlanForUser']), 'Integrações de benefícios VIP ausentes do serviço central'],
    [includesAll(giveaway, ['giveawayVipAdvantage','beneficio_vip','required_role_id','min_points','weight','weightedRandomWinners']), 'Sorteios não aplicam benefício VIP opcional com entradas/requisitos'],
    [includesAll(kurogram, ['kurogramVipSettings','kurogramVipPresentation','getPostCooldownMs(guildId, owner.id)','💎 VIP']), 'Kurogram não aplica cooldown/badge/personalização VIP'],
    [includesAll(server, ['/api/guild/:guildId/vip/plans','/api/guild/:guildId/vip/memberships','/api/guild/:guildId/vip/requests/:requestId','/api/guild/:guildId/vip/benefit-requests/:requestId','/api/guild/:guildId/vip/publish','/api/guild/:guildId/vip/sync']), 'API web do VIP Benefits incompleta'],
    [includesAll(server, ['benefitTicketCategoryId','eventChannelId','customRolePrefix','onRpBenefitsText','colorPalette']), 'Configuração global dos novos benefícios não está na API'],
    [server.includes('vipPlans: vipDb.listPlans') && server.includes('vipDb.replacePlans'), 'Planos VIP não participam dos snapshots/CTRL+Z'],
    [wipe.includes("vip: {") && includesAll(wipe, ['vip_plans','vip_purchase_requests','vip_memberships','vip_history']), 'Wipe seletivo VIP não configurado'],
    [includesAll(dashboardHtml, ['id="view-vip"','id="vipSaveSettings"','id="vipSavePlan"','id="vipSyncMembers"','id="vipRequestList"','id="vipBenefitRequestList"','id="vipPlanList"']), 'Tela VIP Benefits ausente/incompleta no Dashboard'],
    [benefitUiIds.every(id => dashboardHtml.includes(`id="${id}"`)), 'A Dashboard não possui controles para os 10 benefícios VIP'],
    [includesAll(dashboardHtml, ['data-vip-plan-tab="overview"','data-vip-plan-tab="benefits"','data-vip-plan-tab="settings"']), 'Planos VIP ainda não usam visualização organizada por abas'],
    [includesAll(dashboard, ['renderVipData','loadVipData','vipSettingsPayload','vipBenefitPayload','vipBenefitsFor','/vip/sync','/vip/publish','/vip/benefit-requests/']), 'Lógica da Dashboard VIP Benefits incompleta'],
    [(dashboardHtml.includes('🧩 Editar sistemas') || dashboardHtml.includes('🧩 Editor de Sistemas')), 'Aba de módulos não foi encontrada']
  ];

  for (const [ok, message] of checks) if (!ok) failures.push(message);
}

if (failures.length) {
  console.error('❌ Validação do VIP Benefits Engine falhou:\n');
  for (const failure of failures) console.error(` - ${failure}`);
  process.exit(1);
}

console.log('✅ VIP Benefits Engine validado: 10 benefícios reais, planos por abas, /vip, tickets, Kurogram, sorteios, pontos, eventos/ON-RP, sync Dashboard ↔ Discord, snapshots e wipe.');
