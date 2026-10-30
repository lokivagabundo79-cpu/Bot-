# Nexora Bot v6.31.0 — Estabilidade Geral

## Correções críticas
- Entrada e Saída usam agora uma única fonte de verdade (`welcomeSystem`) no bot e na Dashboard.
- Migração automática preserva mensagens, cores, banners e canais do sistema legado de boas-vindas.
- DM de boas-vindas respeita o estado real do módulo e não continua enviando após desativação.
- `/customizarbot` virou a implementação oficial e `/customizarobot` é apenas um alias legado.
- Proteção contra canais/categorias duplicados aplicada ao `/customizarbot` oficial.
- Catálogo de módulos e mapa comando → módulo centralizados em `config/modules.js`.
- Cobertura corrigida para RP Status, Perfil, Interações, Loja, Comunidade e comandos centrais.

## Segurança e operação
- Logout da Dashboard revoga a sessão no backend.
- OAuth normal da Dashboard não pede mais `guilds.join`.
- Respostas HTTP 500 não devolvem mensagens internas brutas.
- Backup físico do SQLite com retenção e opção de diretório persistente.
- Backup no encerramento e shutdown limpo em SIGTERM/SIGINT.
- URL antiga do Railway removida do front; proxies same-origin incluídos para Netlify, Cloudflare Pages e Vercel.

## Comercial e site
- Exclusive removido do catálogo/compra públicos; suporte interno mantido apenas para licenças administrativas legadas.
- “Assistente” renomeado para “Ações rápidas”, pois o recurso é determinístico e não usa IA.
- Arquivos `.orig`, notas de deploy e documentação interna removidos da pasta pública do site.

## Qualidade
- Versão do produto e package alinhadas em 6.31.0.
- `AUTO_SYNC_COMMANDS=true` alinhado entre runtime e `.env.example`.
- `npm run validate` agora cobre módulos, segurança e smoke tests de estabilidade.
