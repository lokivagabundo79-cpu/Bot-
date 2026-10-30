# Nexora Bot 6.60.4 — Reels, colaborações e verificado

- `/kurogram publicar`: escolha `tipo: Reel` e envie `midia1` como vídeo, ou informe `mensagem` com link de vídeo do Discord. Vídeos na Mídia 1 também são reconhecidos automaticamente se não indicar tipo. Até cinco imagens para carrossel.
- `/kurogram reel` permanece por compatibilidade. Nomes customizados (como `/instagram`) continuam sendo tratados pelo configurador do bot.
- Colaboração: `deferReply` antecipado evita timeout de modal durante busca de usuário/escrita; registro separado de notificação; logs específicos; aceita ID ou menção; confirmação idempotente e dados órfãos ignorados.
- Selo azul da imagem fornecida incluído em `assets/kurogram-verified.png`. Defina `KUROGRAM_VERIFIED_EMOJI_ID` no Railway após criar emoji no servidor. Permissões de verificação continuam em `/kurogramplus verificar` e `/kurogramplus desverificar`.

## Implantação

1. Faça backup do banco `pontos.db` externo/volume. Não substitua o banco existente.
2. Configure `KUROGRAM_VERIFIED_EMOJI_ID` se quiser o selo exato (caso contrário usa ☑️).
3. Execute `npm ci`, `npm run check`, `npm run validate:kurogram` e `npm run deploy`.
4. Implante a versão no Railway e teste colaboração com dois usuários.

`ERR-4CC007` é um identificador do manipulador global e não fornece a causa completa; caso persista, use os logs `[Kurogram]` no Railway.
