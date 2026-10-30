# Nexora Bot v6.61.5 — Hotfix do /nexora-instagram publicar

## Correção

- Evita `DiscordjsTypeError [CommandInteractionOptionNotFound]: Required option "midia1" not found` (ERR-7404AF).
- Lê de forma segura `midia1` até `midia5`, inclusive em schemas antigos do Discord.
- Suporta opções antigas `midia`, `imagem`, `foto`, `arquivo`, `anexo`, `media` e anexos da interação resolvidos diretamente.
- Quando não chega anexo, retorna explicação privada em vez de erro genérico.
- Mantém publicação direta de 1 a 5 fotos (carrossel), 1 vídeo (Reel) e legenda opcional.
- Nenhuma tabela, dado ou canal existente é apagado. Site continua v5.61.0.

## Instalar

**HOTFIX (recomendado se a pasta atual já usa o bot v6.61.4):** extraia o conteúdo de
`Nexora-Bot-v6.61.5-HOTFIX-Instagram-Publicar.zip` dentro de `Nexora-Bot-Atual`, substituindo os arquivos.

**ZIP COMPLETO:** extraia `Nexora-Bot-v6.61.5-Instagram-Publicar-COMPLETO.zip`, abra a subpasta
`Nexora-Bot-Atual` e copie seu conteúdo para a pasta já ligada ao GitHub.

**Importante:** preserve seus arquivos `.git`, `.env`, o banco `pontos.db` e seu volume Railway.

No CMD dentro da pasta Nexora-Bot-Atual:

```bat
git status
git add .
git commit -m "Nexora Bot v6.61.5 - corrigir Instagram publicar"
git push origin main
```

Depois do deploy do Railway, sincronize o registro do slash command no Discord:

```bat
npm run deploy
```

Para múltiplas guilds, confira se `GUILD_ID` ou `GUILD_IDS` estão configurados no ambiente do deploy. Se a sincronização automática estiver habilitada, reiniciar o serviço também pode atualizar os comandos.

## Verificar

```bat
npm run validate:kurogram
npm run validate:release
```

1. Envie `/nexora-instagram publicar` com `midia1` + legenda.
2. Tente 2 a 5 imagens e abra o carrossel.
3. Tente um vídeo isolado como Reel.
4. Se as opções de mídia não aparecerem, confirme o sucesso de `npm run deploy` e reabra o Discord.

Os testes locais do handler e de compatibilidade passaram, mas a publicação online requer testar no servidor após o deploy.
