# Nexora v6.23.9 — Stale Alias Hotfix

- Mantém aliases Nexora legados sempre resolvíveis durante propagação/renomeação.
- Corrige `/nexora-instagram ...` caindo em “comando desatualizado” após sincronização incremental.
- Adiciona fallback que resolve o nome público atual diretamente pelo mapa de comandos carregados.
- Não altera a estrutura dos slash commands nem força uma nova sincronização completa.
