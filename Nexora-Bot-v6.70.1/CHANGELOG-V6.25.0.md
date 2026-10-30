# Nexora Bot v6.25.0 — Turmas & Progressão

## Novo sistema escolar

- Banco persistente para turmas personalizadas por servidor.
- Turmas editáveis: nome, ano, nome da sala, cargo do Discord e capacidade informativa.
- Reorganização com prévia: randomizar, equilibrar e wipe apenas dos cargos de turma.
- Mudança manual de aluno entre turmas do mesmo ano.
- Progressão escolar automática e manual.
- Metas de pontos configuráveis por ano (padrão: 80 / 120 / 180).
- Opção para resetar os pontos ao passar de ano.
- Opção para colocar automaticamente o aluno na turma menos cheia do novo ano.
- Cargos de 1º, 2º e 3º ano configuráveis pela Dashboard.
- Histórico próprio de reorganizações, promoções e edição de turmas.
- Auditoria geral da Nexora integrada às ações escolares.

## Segurança de dados

- Wipe de turmas remove somente cargos de turma; não apaga pontos, advertências, missões ou perfil.
- Randomização/equilíbrio atuam somente nas turmas do ano escolhido.
- Mudança simples de turma não permite trocar o ano escolar por engano.
- Promoção valida cargo e turma de destino antes de aplicar alterações.

## Integração com comandos existentes

- `/equilibrar` agora usa as turmas configuradas na Dashboard e permite escolher 1º, 2º ou 3º ano.
- `/turmas ver` passa a ler as turmas dinâmicas do banco em vez de ficar preso a 1-A/1-B/1-C.
- `/turmas alunos` aceita nome ou ID da turma.
