const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const src = fs.readFileSync(path.join(__dirname, '../commands/ficha.js'), 'utf8');
const from = src.indexOf('function formInput(');
const to = src.indexOf('async function beginCreation(', from);
assert(from > 0 && to > from, 'Funções do formulário/painel não encontradas');

class Builder {
  constructor() { this.props = {}; this.components = []; }
  setCustomId(v) { assert(v.length <= 100); this.props.customId = v; return this; }
  setLabel(v) { assert(v.length <= 45, `Rótulo grande: ${v}`); this.props.label = v; return this; }
  setTitle(v) { assert(v.length <= 45, `Título grande: ${v}`); this.props.title = v; return this; }
  setStyle(v) { this.props.style = v; return this; }
  setRequired(v) { this.props.required = v; return this; }
  setPlaceholder(v) { assert(v.length <= 100); this.props.placeholder = v; return this; }
  setMaxLength(v) { assert(v <= 4000); this.props.maxLength = v; return this; }
  setValue(v) { this.props.value = v; return this; }
  setColor(v) { this.props.color = v; return this; }
  setDescription(v) { assert(v.length <= 4096, 'Descrição ultrapassa limite do embed'); this.props.description = v; return this; }
  setFooter(v) { this.props.footer = v; return this; }
  setEmoji(v) { this.props.emoji = v; return this; }
  addComponents(...v) { this.components.push(...v); assert(this.components.length <= 5); return this; }
}

const fns = vm.runInNewContext(src.slice(from, to) + '\n({ createFormModal, createPersonalityModal, createLoreModal, whitelistPanelPayload, whitelistGuidePayload })', {
  process: { env: {} },
  ModalBuilder: Builder, TextInputBuilder: Builder, EmbedBuilder: Builder,
  ActionRowBuilder: Builder, ButtonBuilder: Builder,
  TextInputStyle: { Paragraph: 2, Short: 1 },
  ButtonStyle: { Success: 3, Primary: 1, Secondary: 2 },
  MessageFlags: { Ephemeral: 64 }, PREFIX: 'ficha',
  PERSONALITY_PART_MAX: 2000, LORE_PART_MAX: 3900,
  clean: (value, max = null) => String(value ?? '').trim().slice(0, max || undefined),
  getGuildConfig: () => ({ theme: { primary: '#5865f2' }, identity: { footer: 'Nexora' } }),
  hexToInt: () => 0x5865f2
});

for (const [name, n] of [['createFormModal', 4], ['createPersonalityModal', 2], ['createLoreModal', 2]]) {
  const modal = fns[name]();
  assert.equal(modal.components.length, n, `${name}: campos`);
  assert(modal.props.title.length <= 45);
}
const p = fns.whitelistPanelPayload('guildId');
assert(p.embeds[0].props.description.includes('3 formulários'));
assert.equal(p.components[0].components.length, 3);
assert(p.components[0].components.some(x => x.props.customId === 'ficha:guide'));
assert(p.components[0].components.some(x => x.props.customId === 'ficha:start'));
const g = fns.whitelistGuidePayload();
assert.equal(g.flags, 64, 'Guia deve ser privado');
assert(g.embeds[0].props.description.includes('13+'));
assert(g.embeds[0].props.description.includes('Continuação'));
assert(g.components[0].components.some(x => x.props.customId === 'ficha:start'));
assert(src.includes('if (action === "guide")'));
assert(src.includes('return interaction.reply(whitelistGuidePayload())'));
assert(src.includes('if (kind === "create_step3")'));
assert(src.includes('return interaction.showModal(createFormModal())'));
assert(src.includes('return interaction.showModal(createPersonalityModal())'));
assert(src.includes('return interaction.showModal(createLoreModal())'));
console.log('✅ Whitelist guiada: 3 formulários, guia privado, limites e botões válidos.');
