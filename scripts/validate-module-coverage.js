const fs = require('node:fs');
const path = require('node:path');
const { COMMAND_MODULE_MAP, CORE_COMMANDS, MODULE_KEYS } = require('../config/modules');

const commandsDir = path.join(__dirname, '..', 'commands');
const files = fs.readdirSync(commandsDir).filter(file => file.endsWith('.js'));
const knownModules = new Set([...MODULE_KEYS, 'security']);
const errors = [];

for (const [command, moduleName] of Object.entries(COMMAND_MODULE_MAP)) {
  if (!knownModules.has(moduleName)) {
    errors.push(`/${command} aponta para módulo inexistente: ${moduleName}`);
  }
}

for (const file of files) {
  const source = fs.readFileSync(path.join(commandsDir, file), 'utf8');
  const match = source.match(/\.setName\s*\(\s*["']([^"']+)["']\s*\)/s);
  const commandName = match?.[1] || path.basename(file, '.js');

  if (CORE_COMMANDS.has(commandName)) continue;
  if (COMMAND_MODULE_MAP[commandName]) continue;

  errors.push(`/${commandName} (${file}) não está associado a nenhum módulo nem marcado como comando central.`);
}

if (errors.length) {
  console.error('❌ Cobertura modular incompleta:');
  for (const error of errors) console.error(` - ${error}`);
  process.exit(1);
}

console.log(`✅ Cobertura modular completa: ${files.length} comandos verificados.`);
