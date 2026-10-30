# Nexora v6.40.0 — VIP Benefits Engine

Compatível com Dashboard v5.17.0.

## VIP Benefits Engine

Os benefícios VIP deixaram de ser apenas texto do plano e passaram a ser recursos executáveis por plano:

1. Cargo personalizado estético (nome + HEX, `hoist=false`, sem permissões).
2. Emojis e figurinhas com cota mensal, ticket privado, anexo e aprovação da Staff.
3. Cores VIP via paleta configurável e cargos estéticos não destacados.
4. Evento mensal com cota, proposta por modal, ticket, aprovação e publicação automática.
5. Sorteios com vantagem VIP opcional: entradas ponderadas e bypass opcional de cargo/pontos.
6. Benefícios ON-RP via catálogo, cota mensal, ticket e aprovação da Staff.
7. Bônus de pontos por aula condicionado ao benefício do plano.
8. Cooldown VIP configurável no Kurogram (20 min por padrão).
9. Badge VIP no perfil e publicações do Kurogram.
10. Personalização Kurogram com banner, cor e moldura.

## /vip

- Central única para aquisição e uso dos benefícios.
- Membro ativo vê plano, validade, benefícios e uso mensal.
- Ações aparecem somente quando o plano possui o benefício.
- Compra continua abrindo ticket privado com plano/preço.
- Tickets de benefício possuem Aprovar / Rejeitar / Fechar.

## Dashboard / API

- Planos guardam `benefits_json` individualmente.
- Novas tabelas: personalização, solicitações de benefício e uso/cotas.
- API permite editar os 10 benefícios por plano.
- Atendimento VIP reúne compras e solicitações de benefício.
- Configuração global inclui categoria de benefícios, canal de eventos, paleta de cores, prefixo de cargo e catálogo ON-RP.
- Snapshot/CTRL+Z e wipe continuam cobrindo o sistema VIP.

## Integrações

- Kurogram aplica cooldown, badge, banner, cor e moldura conforme o VIP ativo.
- /sorteio aceita cargo requisito, pontos mínimos e habilitação explícita da vantagem VIP.
- Sorteios usam peso por entrada mantendo vencedores únicos.
- Auto-setup ganhou canal `events` e /customizarbot ganhou o vínculo correspondente.

## Validação

- 196 arquivos de produção no check de sintaxe.
- 71 comandos cobertos pelo mapa modular.
- VIP Benefits Engine, Foundation, release, segurança web, componentes, Organizações, Clubes, QoL, smoke, deep audit e auditoria comercial aprovados.
