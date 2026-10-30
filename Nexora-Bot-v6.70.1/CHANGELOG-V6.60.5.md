# Nexora Bot v6.60.5 — Carrossel com setas, data e local

Inclui as melhorias v6.60.4 (colaboração, Reel integrado ao publicar e selo verificado).

- `/kurogram publicar` (ou `/instagram publicar` após customização): opção **local** para indicar endereço ou ponto de referência de RP.
- Data e hora de publicação exibidas automaticamente no card do post usando timestamp do Discord, no fuso do leitor.
- Carrossel de até 5 imagens com **⬅️ Anterior**, **contador X / Y** e **➡️ Próxima**, uma imagem por vez; atualização da mesma mensagem para todos os membros.
- Posição preservada ao atualizar likes, comentários e colaboração. Botões voltam após reiniciar o bot.
- Novas imagens do carrossel copiadas como anexos permanentes da postagem para evitar links temporários de interações expirados. Posts antigos continuam suportados quando possuírem URLs acessíveis.
- Não é possível colocar botões sobre a própria foto na interface nativa Discord, por isso aparecem diretamente sob ela.

## Deploy
Faça backup do `pontos.db` externo/volume, depois execute `npm ci`, `npm run check`, `npm run validate:kurogram`, `npm run deploy`, e atualize no Railway.
O selo de verificado requer emoji do servidor e `KUROGRAM_VERIFIED_EMOJI_ID`, conforme CHANGELOG-V6.60.4.md.
