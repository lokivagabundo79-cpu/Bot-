# Nexora Bot v6.22.0 — Professores & Aulas

## Novo fluxo acadêmico no Dashboard

- Professores podem ser cadastrados individualmente pelo dono/equipe autorizada do servidor.
- Professor cadastrado entra no Dashboard com o próprio Discord e recebe acesso limitado à área **Professores & Aulas**.
- O dono pode escolher qual cargo representa os alunos e definir pontos/matéria padrão.
- O professor visualiza a lista de alunos, pesquisa, marca os participantes e registra a aula.
- Ao confirmar a aula, os pontos são gravados diretamente em `users` e no `history` já usado pelo `/pontos`.
- Cada aula também cria registros próprios de sessão e presença, permitindo auditoria e histórico no Dashboard.
- O bônus VIP de pontos continua sendo aplicado quando configurado no servidor.
- Professores não podem adicionar/remover outros professores nem alterar a configuração acadêmica.
- O Wipe de **Pontos & histórico** inclui sessões/presenças de aula, preservando a lista de professores e a configuração da área.

## Banco de dados

Novas tabelas persistentes:

- `nexora_class_settings`
- `nexora_teachers`
- `nexora_class_sessions`
- `nexora_class_attendance`

Não é necessário executar migração manual: as tabelas são criadas automaticamente na inicialização.
