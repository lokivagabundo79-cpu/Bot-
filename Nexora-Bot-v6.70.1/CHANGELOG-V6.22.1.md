# Nexora Bot v6.22.1 — Perfil ao vivo

## Correção

- O `/perfil` agora registra a mensagem pública mais recente por usuário/canal.
- Perfis publicados recebem o botão **Atualizar perfil** para qualquer pessoa puxar os dados mais recentes do banco sem executar o comando de novo.
- Ao registrar uma aula pelo Dashboard, os perfis públicos já publicados dos alunos pontuados são atualizados automaticamente no Discord.
- Pontos adicionados pela área **Professores & Aulas** aparecem imediatamente no perfil público quando houver uma mensagem rastreada.
- Mensagens apagadas/canais inválidos são removidos automaticamente do rastreamento.

## Banco

Nova tabela criada automaticamente:

- `nexora_live_profiles`

Não é necessária migração manual.
