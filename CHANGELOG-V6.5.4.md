# Nexora V6.5.4

## Correções

- Corrige o erro ao abrir **/central → Segurança** em bancos vindos de versões anteriores.
- Adiciona migração automática e segura de `security_metrics` do formato legado `(guild_id, metric, value)` para o formato atual.
- Preserva os contadores de segurança existentes durante a migração.
- Mantém o `/ticket` sem banner/imagem, tanto no painel quanto no ticket aberto.
- O pacote de deploy não inclui `data/pontos.db`, evitando sobrescrever o banco do servidor durante uma atualização.
