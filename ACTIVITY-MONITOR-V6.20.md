# Nexora Activity Monitor

O monitor começa a contar a partir do momento em que encontra o membro pela primeira vez. Isso evita marcar toda a base como inativa imediatamente depois do deploy.

## Padrões
- Atenção: 2 dias
- Inativo: 3 dias
- Crítico: 7 dias
- Revisar remoção: 30 dias
- Base do status: última mensagem
- Alertas no Discord: desligados por padrão

Os quatro limites podem ser alterados pelo Dashboard. **Revisar remoção não remove ninguém automaticamente**.
