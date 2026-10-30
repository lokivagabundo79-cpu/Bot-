# Nexora v6.33.0 — Estabilidade Profunda

Revisão completa feita sobre a base v6.32.0, com foco em bugs visíveis e falhas silenciosas entre bot, dashboard e Discord.

## Correções principais

- Componentes persistentes agora respeitam o estado do módulo. Botões, menus e modais de sistemas desativados deixam de executar ações por fora do bloqueio dos slash commands.
- Canais usados para tickets, segurança, boas-vindas, saída e logs agora são validados como canais realmente enviáveis (texto/anúncios), evitando salvar fóruns, voz ou tipos incompatíveis.
- Limpeza do canal único de logs corrigida. Ao remover a seleção no painel, os aliases antigos também são apagados e não reaparecem ao recarregar.
- Tickets ganharam validação adicional antes de enviar painel/logs para um canal configurado.
- Auditoria de integração bot ↔ site reforçada com validação de rotas, IDs do DOM, módulos, canais, logs e versões.

## Dashboard v5.10.0

- Selects grandes de canais/cargos recebem busca automática a partir de 12 opções.
- O dropdown nativo gigante foi substituído por uma lista pesquisável com rolagem e limite visual, sem alterar os IDs/valores usados pelas APIs existentes.
- Selects de Tickets, Segurança e Entrada & Saída priorizam apenas canais de mensagem compatíveis.
- Componente de seleção mantém estado disabled, seleção atual, eventos `input/change`, acessibilidade básica e restauração segura do select original.

## Auditoria

A nova rotina `npm run validate:deep` verifica também:

- versão do pacote e do produto;
- bloqueio de componentes de módulos desligados;
- sincronização/limpeza do canal único de logs;
- validação de canais de mensagem;
- duplicidade de IDs HTML;
- elementos usados por `getElementById` que não existem;
- rotas `/api/...` usadas pelo dashboard sem correspondente no backend;
- presença da correção dos selects pesquisáveis.

Nenhuma migração de banco é necessária para esta versão.
