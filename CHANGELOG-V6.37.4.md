# Nexora v6.37.4 — Hotfix de posts órfãos do Kurogram

## Kurogram
- Corrige o caso em que uma publicação ainda existe no Discord, mas o registro correspondente sumiu do banco atual.
- `/nexora-instagram postagem` agora diferencia post inexistente de post órfão e mostra o link da mensagem quando ela ainda existe.
- O comando administrativo de likes tenta reindexar automaticamente uma publicação órfã a partir da mensagem do Discord.
- A reindexação só acontece quando o perfil do autor ainda existe no banco e pode ser identificado com segurança pelo username do card.
- Se o perfil do autor também sumiu, o bot não inventa o dono: informa o problema e mantém o link da mensagem para recuperação manual.

## Dashboard Admin
- A consulta/edição de likes de publicação também tenta reindexar posts órfãos antes de retornar erro.
- Reindexações realizadas pela Dashboard entram no audit log administrativo e no log social configurado.

## Segurança e integridade
- Um ID encontrado em outro servidor não é reutilizado.
- A recuperação preserva o ID original, autor, mídia, legenda, canal, mensagem e data quando esses dados ainda estão disponíveis.
- Likes/comentários antigos que já tenham sido realmente apagados do banco não podem ser recriados apenas pela mensagem do Discord.
