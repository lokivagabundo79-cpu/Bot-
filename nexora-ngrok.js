// Inicializacao do Nexora com tunel HTTPS ngrok.
// Execute com: node --env-file=.env nexora-ngrok.js
'use strict';

// Inicializa o bot e a API na porta definida no .env / comando de startup.
require('./index.js');

const ngrok = require('@ngrok/ngrok');

async function iniciarTunel() {
  if (!process.env.NGROK_AUTHTOKEN) {
    console.error('[Nexora/ngrok] NGROK_AUTHTOKEN nao configurado. Bot continua funcionando; tunel indisponivel.');
    return;
  }
  const porta = Number(process.env.PORT || '25639');
  const domain = (process.env.NGROK_DOMAIN || '').trim().replace(/^https?:\/\//, '').replace(/\/$/, '');
  const config = {addr: `127.0.0.1:${porta}`, authtoken_from_env: true};
  if (domain) config.domain = domain;
  try {
    const listener = await ngrok.forward(config);
    console.log(`[Nexora/ngrok] HTTPS ativo: ${listener.url()}`);
  } catch (error) {
    console.error('[Nexora/ngrok] Falha no tunel HTTPS:', error.message);
  }
}

void iniciarTunel();
