# Nexora v6.62.1 / Site v5.61.3 — Qualidade focada

Entregue (código, sem deploy):
- Whitelist web: histórico persistente de submissões, reenvios e decisões (migração aditiva); transações para evitar registros parciais; endpoint staff de histórico.
- Automações: log de sucesso e falha, limite de 200 registros por servidor, marcação de execução somente ao concluir a ação, proteção contra @everyone/@here e intervalo de 10 segundos por pessoa/regra no gatilho por mensagem.
- Dashboard: aba de automações exibe últimos 20 eventos e motivo das falhas; acesso aos detalhes requer permissão do módulo.
- Dashboard: /painel e /dashboard agora usam a mesma Whitelist moderna da v5.61.1 (antes /painel exibia a v5.61.0).
- Dashboard Whitelist: aprovações de fichas feitas no Discord agora usam a rota correta, e histórico das fichas feitas pelo site pode ser visualizado ao abrir a ficha.
- Deploy: mensagem de TOKEN ausente explica diferença entre CMD local e Variables do Railway.
- Versões de bot/site e cache de assets alinhados.

Não alterado: Kurogram/Instagram, Nexora Phone, banco de dados de produção, chaves e credenciais.

Ainda não entregue: melhorias completas de Turmas, Enfermaria, Tickets, Economia, Missões, Polícia, Sorteios, VIP e todos os demais módulos do prompt.
As implementações acima precisam de testes reais no Discord e Railway antes de produção.

Detalhe: /painel aprova fichas de origem Discord pela rota de decisão correta; /celular foi classificado como comando central e validadores com versões fixas foram atualizados.
