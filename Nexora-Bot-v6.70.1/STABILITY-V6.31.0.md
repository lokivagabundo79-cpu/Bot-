# Nexora v6.31.0 — Estabilidade Geral

- Boas-vindas unificadas entre Discord e Dashboard (`welcomeSystem`).
- `/customizarbot` vira a única implementação; `/customizarobot` permanece como alias.
- Catálogo e mapa de módulos centralizados em `config/modules.js`.
- Cobertura corrigida para `/rpstatus`, `/perfil`, `/interacao`, `/loja`, `/comunidade` e `/mensagem`.
- Plano Exclusive removido das rotas públicas/compra; mantido apenas para licenças administrativas legadas.
- Versões e AUTO_SYNC alinhados.
- Logout revoga a sessão no backend; OAuth da Dashboard não pede mais `guilds.join`.
- Respostas 500 não expõem mensagens internas.
- Backup físico do SQLite com retenção.
- Encerramento limpo em SIGTERM/SIGINT.
- Validadores de módulos, segurança e smoke test entram no `npm run validate`.
- Site público limpo de `.orig`, documentação e arquivos de deploy antigos.
- “Assistente” renomeado para “Ações rápidas” para não sugerir uso de IA.
