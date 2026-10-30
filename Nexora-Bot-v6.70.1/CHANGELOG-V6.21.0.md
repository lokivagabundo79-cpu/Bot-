# Nexora v6.21.0 — Central de Permissões por Cargo

## Novo

- Nova Central de Permissões integrada ao Dashboard.
- O dono seleciona qualquer cargo do Discord e define exatamente quais áreas ele pode administrar.
- Presets: Professor, Moderador, Coordenador, Administrador e Personalizado.
- Permissões separadas para Pontos, Escola/RP, Mundo/Sistemas e Operação/Moderação.
- Permissões críticas exigem uma confirmação extra antes de salvar.
- Auditoria registra alterações e remoções de permissões por cargo.

## Pontos

- `points.add`, `points.mass`, `points.remove` e `points.set` agora são independentes.
- O hotfix de Professor foi preservado: cargos antigos de professor continuam pontuando até serem configurados na Central.
- Depois que um cargo de Professor é salvo na Central, a configuração explícita passa a controlar as permissões de pontos daquele cargo.

## Integrações

A nova permissão por cargo já é usada em:

- Pontos
- Advertências
- Missões
- Fichas
- Aprovações
- Eventos
- Gangues e territórios
- Polícia
- Economia
- VIP
- Times
- Tickets
- Mensagens
- Segurança
- Kurogram
- Moderação avançada

## Dashboard

- Nova aba `🔐 Permissões`.
- Resumo dos cargos configurados.
- Contagem de permissões por cargo.
- Presets rápidos e edição por categoria.
- Acesso à aba pode ser delegado pela `Equipe do servidor` através da permissão `Permissões de cargos`.
