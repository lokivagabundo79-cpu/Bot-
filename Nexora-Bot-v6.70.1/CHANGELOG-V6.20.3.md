# Nexora v6.20.3 — Hotfix de permissão dos Professores

## Corrigido

- Professores agora podem usar `/pontos adicionar` e `/pontos massa` normalmente.
- `/pontuar massa` usa a mesma correção.
- O bot continua priorizando o cargo **Professor** configurado na Central/Dashboard.
- Adicionado fallback para servidores antigos: cargos com nomes como `Professor`, `Professora`, `Docente` ou `Teacher` também são reconhecidos quando o ID ainda não foi configurado.
- Adicionado suporte ao `PROFESSOR_ROLE_ID` como fallback legado opcional.
- Staff, administradores e gerência do bot continuam com acesso normalmente.

## Segurança

A correção não libera pontuação para membros comuns: o usuário precisa ser Staff/Admin/Gerência ou possuir um cargo de professor reconhecido.
