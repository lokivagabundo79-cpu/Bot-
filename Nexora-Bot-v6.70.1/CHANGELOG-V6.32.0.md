# Nexora v6.32.0 — Proteção Web / API

## Segurança adicionada
- Proxy secret opcional/fortemente recomendado (`NEXORA_PROXY_SECRET`) para impedir acesso direto às rotas protegidas do Railway.
- Validação de `Origin` com `NEXORA_SITE_URL` e `NEXORA_ALLOWED_ORIGINS`.
- Rate limit por IP separado para endpoints públicos, autenticação, leitura, escrita e webhook.
- Headers HTTP de segurança em todas as respostas da API.
- Logs de tentativas bloqueadas sem registrar token de sessão.
- Rotas públicas, OAuth do Discord e webhook de licença preservados com suas validações próprias.

## Compatibilidade
Se `NEXORA_PROXY_SECRET` não estiver configurado, o servidor continua funcionando em modo compatível e registra um aviso no boot. Ao configurar a mesma chave no Railway e no host do site, o bloqueio de acesso direto entra em vigor automaticamente.
