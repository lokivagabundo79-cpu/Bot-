# Nexora v6.37.2 — Hotfix de Clubes

## Corrigido
- O líder cadastrado de um clube agora é reconhecido pelo `leader_id` salvo no próprio clube.
- O cargo global `Líder de Clube` deixou de ser requisito obrigatório para abrir ou usar o painel do líder.
- Removido o erro visual `<@&null>` quando o cargo global de líder não está configurado.
- Botões antigos do painel de líder voltam a funcionar para o líder correto mesmo se o cargo global tiver sido apagado.
- Links temporários do CDN do Discord já expirados não são mais enviados como imagem do embed.
- O catálogo informa quando a imagem salva expirou, em vez de exibir apenas `Falha ao carregar a imagem`.
- Cadastro/edição de clubes rejeita URL não HTTP(S) e links temporários do Discord que já expiraram.

## Regra de permissão
A fonte de verdade para liderança é o vínculo persistido no clube. O cargo global continua sendo usado como compatibilidade para clubes legados, mas não bloqueia líderes já cadastrados.
