# Nexora Bot v6.26.1 — Hotfix de Ranking e Progressão

## Correção principal
- O `/ranking` não depende mais de um cargo genérico `1º Ano`, `2º Ano` ou `3º Ano` para listar os alunos.
- O ano escolar agora é reconhecido pelo sistema central de turmas: cargo de ano, cargo da turma (ex.: 2-A/2-B) ou cargo legado recuperado automaticamente pelo nome.
- Em caso de conflito de cargos antigos, o maior ano reconhecido vence. Ex.: `1º Ano` + `Turma 2-A` passa a ser tratado como **2º Ano**.
- O ciclo de progressão limpa automaticamente cargos de anos/turmas anteriores quando o bot tem permissão para removê-los.
- Cargos antigos como `🎓 2º Ano`, `2° Ano`, `Segundo Ano` e equivalentes são reaproveitados mesmo se o ID tiver sumido da configuração.
- As metas do ranking agora respeitam os valores configurados na Dashboard, em vez de ficarem presas em 80/120/180.

## Consistência
- `/pontos ver`, `/status` e `/perfil` usam o mesmo resolvedor de ano escolar do sistema de progressão.
- A Dashboard também recebe o ano corrigido porque usa o mesmo serviço escolar no backend.
- Um aluno promovido para o 2º ano com pontos resetados passa a aparecer como `0/meta do 2º ano`, e não mais `0/80` no 1º ano.

## Compatibilidade
- Nenhum wipe é necessário.
- Nenhuma nova variável de ambiente é necessária.
- Nenhum comando slash novo foi criado.
