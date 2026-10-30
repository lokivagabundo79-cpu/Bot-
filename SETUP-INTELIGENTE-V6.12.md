# Setup inteligente — NEXORA v6.12

O Nexora agora trabalha de forma idempotente: antes de criar um recurso, procura um equivalente já existente.

## O que é considerado equivalente
- diferenças de emoji;
- maiúsculas/minúsculas;
- acentos;
- separadores como `・`, `-`, `_`, `|`;
- canais RP Status que mudam o texto de estado;
- aliases comuns de boas-vindas/saída.

## Segurança
Recursos reaproveitados são apenas vinculados à configuração. Eles não são marcados como criados pelo Nexora e, portanto, não são removidos pelo CTRL Z.

## Exemplos
- `📱・logs-social` reaproveita `📱 logs-social`;
- `📌・INFORMAÇÕES` reaproveita `INFORMAÇÕES`;
- `【 RP Status 】 🔴 OFFLINE` reaproveita `【 RP Status 】 🟡 RP LIVRE`;
- boas-vindas detecta `bem-vindos`, `boas-vindas`, `welcome` ou `entrada`;
- saída detecta `saidas`, `despedidas`, `adeus` ou `leave`.
