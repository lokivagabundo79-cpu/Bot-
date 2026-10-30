# Nexora Bot v6.26.0 — Wrapped + Progressão automática

## Nexora Wrapped
- Coleta mensagens por membro e canal.
- Registra tempo em call, incluindo sessão ainda em andamento.
- Registra reações recebidas e a mensagem mais reagida.
- Registra entradas, saídas e crescimento líquido.
- Gera ranking geral e Top 5 do período.
- Usa o monitor de atividade existente para identificar o membro mais sumido.
- Suporta período semanal ou mensal.
- Publicação manual e automática em canal configurável.
- Histórico das publicações no banco.
- Filtros por cargos ignorados e categorias que aparecem no resumo.

## Correção — promoção escolar
- A promoção é verificada imediatamente após /pontos adicionar e /pontos definir.
- /pontuar massa agora verifica e executa a progressão aluno por aluno.
- Aulas registradas pela Dashboard verificam a progressão imediatamente.
- Um aluno do 1º ano que atingir a meta configurada (80 por padrão) avança automaticamente para o 2º ano.
- O cargo genérico do próximo ano não é mais obrigatório quando existe uma turma válida do ano de destino.
- Se não houver turma nem cargo do próximo ano, o Nexora tenta criar o cargo de ano automaticamente (requer Gerenciar Cargos).
- Removido o bloqueio persistente que podia impedir a mesma transição em uma temporada futura após wipe/reset.
- A Dashboard informa quantos alunos foram promovidos ao registrar uma aula.
- Falhas de promoção entram no histórico escolar como `promotion_failed`.

## Banco
As novas tabelas `nexora_wrapped_*` são criadas automaticamente no mesmo SQLite persistente. Nenhum wipe é necessário.
