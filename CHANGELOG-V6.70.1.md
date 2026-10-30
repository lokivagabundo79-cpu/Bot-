# Nexora Bot v6.70.1 + Site v5.62.1 — correções e Editor de Sistemas

- Implementado `systems/web/system-editor-core.js`: validação estrita, defaults, hash de conflito para configurações de aparência.
- Implementado `systems/web/system-editor-db.js`: tabelas `nexora_editor_drafts` e `nexora_editor_versions`, criadas automaticamente no SQLite existente, particionadas por `guild_id`, sistema e usuário. Não apagam dados anteriores.
- Implementados endpoints autenticados do Editor: catálogo, detalhes, PATCH draft, POST publish, POST restore.
- Publicação aplica configurações reais do `moduleAppearance`, preservando instalador/comandos existentes, e grava snapshot e auditoria.
- Implementado endpoint de Central RP de indicadores reais para sete sistemas e correção do HTML ausente na Dashboard.
- Alinhadas versões para Bot 6.70.1 / Site 5.62.1.
- Testes de fundamento revisados para aceitar versões superiores à baseline; teste do Editor adicionado.
- Kurogram e seus comandos não foram modificados.

**Segurança**: pacote fornecido sem `.env`, bancos ou backups do servidor. Estas tabelas são adicionadas ao banco existente na inicialização, sem exclusão de registros.

**Limitações**: prévia é estimada, e nem todos os embeds usam o motor universal de aparência. Permissões e configurações de negócio são editadas em seus painéis preexistentes. Não houve teste Discord real nem deploy.
