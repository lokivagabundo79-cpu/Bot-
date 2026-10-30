# NEXORA v6.12.0 — Setup inteligente e anti-duplicação

- O instalador agora procura recursos equivalentes antes de criar canais, categorias e cargos.
- Comparação tolera emojis, acentos, separadores e nomes visuais diferentes.
- Canais existentes podem ser reaproveitados mesmo quando estão em outra categoria; recursos do usuário nunca entram no CTRL Z.
- `/start bot`, reparo e criação manual pelo personalizador evitam duplicatas.
- Estrutura de Polícia reaproveita categoria/canais já existentes.
- Segurança reaproveita a Central e canais equivalentes já presentes na categoria.
- Whitelist procura fóruns existentes antes de criar outro.
- Boas-vindas/saída detectam automaticamente canais comuns como `bem-vindos`, `boas-vindas`, `saidas` e `despedidas`.
- Diagnóstico considera recursos equivalentes como prontos, mesmo quando o ID antigo foi apagado.
- RP Status reaproveita o mesmo palco mesmo quando o texto muda entre OFFLINE/RP LIVRE.
