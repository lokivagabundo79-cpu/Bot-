# Nexora Bot v6.60.3 — Colab, Reel e selo verificado

- **Colab:** corrige falha de notificação no convite. O botão abre seleção de usuário e protege convites já gravados.
- **Publicar:** `/nexora-instagram publicar` (nome personalizável) aceita Mídia 1 a 5, legenda, marcações e **Reel: Sim/Não**. Reel exige vídeo na Mídia 1 e não permite mídias extras no mesmo post.
- **Selo verificado:** agora preparado para exibir o emoji personalizado azul do arquivo `assets/kurogram/verificado.png` ao lado do nome e do @ em perfil e posts. É necessário cadastrar o PNG como emoji do Discord e configurar `KUROGRAM_VERIFIED_EMOJI=<:verificado:ID>` no Railway (Discord não permite usar PNG local diretamente como emoji de texto). Sem configuração, usa `☑️`.
- O selo aparece **somente em perfis verificados pela Staff** com `/kurogramplus verificar`.
- Mantido o menu `•••` nos posts e os dados anteriores do Kurogram.
- Apenas bot, sem atualização da Dashboard. Precisa `npm run deploy` porque foi adicionada a opção `reel` ao `/publicar`.
