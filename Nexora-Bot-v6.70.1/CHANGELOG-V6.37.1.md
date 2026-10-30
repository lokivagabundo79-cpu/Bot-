# Nexora v6.37.1 — Painel visual de Organizações

- `/nexora-organizacoes` agora abre uma central visual paginada, sem campo de busca.
- Até 4 organizações aparecem como cards por página com status, líder, membros, recrutamento, missões e base.
- Botões numerados abrem diretamente a organização.
- Navegação Anterior / Próxima, Todas / Minhas e Atualizar.
- Corrigida a resolução de organizações quando `interaction.member` chega como APIInteractionGuildMember sem `.guild`.
- O painel agora trata falhas locais e mostra uma mensagem útil em vez de cair apenas no erro genérico global.
- O catálogo público continua sincronizado com a Dashboard e passa a recomendar o painel paginado para servidores com muitas organizações.
