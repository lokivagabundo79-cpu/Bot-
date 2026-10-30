# NEXORA v6.19.0 — Universal

A v6.19 expande a Nexora para além de Roleplay sem remover nenhum sistema existente de RP.

## Nexora Commerce
- Novo módulo `commerce`.
- `/loja` concentra catálogo, compra, pedidos, produtos, estoque, cupons e avaliações.
- Produtos podem entregar cargos automaticamente quando o pedido é marcado como entregue.
- Cargos administrativos/sensíveis são bloqueados da entrega automática.
- Dashboard com configuração da loja, produtos, fila de pedidos e cupons.
- Métricas de produtos, pedidos pendentes, entregues, avaliações e faturamento registrado.

## Comunidade & XP
- Novo módulo `community`.
- `/comunidade perfil`, `/comunidade ranking` e `/comunidade daily`.
- XP por mensagem com cooldown anti-spam.
- Níveis, ranking, sequência diária e configuração pelo Dashboard.

## Nexora Flow
- Novo módulo `automations`.
- Automações criadas pelo Dashboard, sem adicionar outro slash command.
- Gatilhos iniciais: membro entrar e mensagem contendo texto.
- Ações iniciais: mandar mensagem, adicionar cargo e remover cargo.
- Variáveis: `{mention}`, `{username}`, `{server}` e `{channel}`.
- Cargos administrativos/sensíveis não podem ser gerenciados pelas automações.

## Setup Universal
Novos presets:
- Loja / Vendas
- Comunidade
- Gaming / Clã
- Criador / Influencer
- Empresa / Equipe
- Presets de RP continuam disponíveis.

## Dashboard
- Novas áreas: Loja & Vendas, Comunidade & XP e Automações.
- Novas permissões independentes para equipes do Dashboard.
- Commerce/Community/Automations integrados a backups de configuração e auditoria.

## Wipe
- Nova categoria Loja & Vendas para produtos, cupons, pedidos e avaliações.
- Nova categoria Comunidade & XP para progressão dos membros.
- Configurações e automações são preservadas no wipe de dados.

## Compatibilidade
- Banco SQLite continua isolado por `guild_id`.
- Todos os módulos são opt-in.
- RP permanece intacto e pode coexistir com Commerce/Community.
