# Nexora Bot v6.61.3 — Publicação direta no Discord

O comando `/nexora-instagram publicar` não abre mais um formulário.

1. Escolha **Mídia 1** (obrigatória): foto ou vídeo.
2. Se quiser, escreva a **Legenda**.
3. Para carrossel, anexe **Mídia 2 a Mídia 5** (opcionais).
4. Pressione Enter para publicar.

O tipo é detectado automaticamente: 1 foto = post, 2 a 5 fotos = carrossel, 1 vídeo = Reel. Não é permitido misturar vídeo com fotos.

**Para quem quiser local e marcar pessoas:** use `/nexora-instagram publicar-avancado`, que mantém o formulário anterior.

O comando principal não pede local, marcações, tipo, link, nem outras opções para publicar.

## Deploy

Na pasta do bot, substitua os arquivos (preservando `.git` e `pontos.db`) e rode:

```sh
git status
git add .
git commit -m "Nexora Bot v6.61.3 - Publicacao direta sem formulario"
git push origin main
```

**Importante:** rode `npm run deploy` para atualizar os parâmetros do slash command no Discord. O Railway publica a nova versão se o deploy automático do GitHub estiver ativo.

## Testes

`node scripts/validate-kurogram-quick-publish.js` e `npm run check`.
