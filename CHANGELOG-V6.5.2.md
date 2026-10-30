# Nexora V6.5.2 — /start bot = RP completo

## Mudança principal

`/start bot` voltou a ser o inicializador completo do RP.

Ao confirmar, o comando:

- ativa os 23 módulos RP do Nexora;
- prepara a base e os canais/cargos necessários que ainda não existirem;
- reaproveita recursos já vinculados em vez de duplicá-los;
- sincroniza imediatamente os slash commands do servidor;
- mantém ferramentas administrativas agrupadas em `/staff` e nos painéis para não poluir o menu `/`;
- mantém comandos de jogador e cidadão disponíveis normalmente;
- registra toda a operação no mesmo histórico seguro do CTRL Z.

## CTRL Z

O CTRL Z agora entende a ação `rp.start.all`.

Ao desfazer um `/start bot`:

- remove somente canais/categorias/cargos criados naquela inicialização;
- não remove recursos antigos ou reaproveitados;
- restaura exatamente o estado anterior de cada módulo;
- sincroniza novamente o menu `/` para remover comandos de módulos que voltaram a ficar desligados;
- preserva módulos que já estavam ativos antes do `/start bot`.

## Segurança de uso

`/start bot` mostra uma confirmação clara antes de criar recursos. `/start reparar` continua sem ativar módulos novos. A instalação administrativa mínima continua disponível pela `/central`.
