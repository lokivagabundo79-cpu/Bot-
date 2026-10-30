# Nexora Bot v6.61.0 — Whitelist web

## O que foi adicionado
- Portal público de whitelist, com login OAuth do Discord, respostas em etapas e exemplos.
- Link `/whitelist.html?guildId=ID_DO_SERVIDOR` do seu site; se o site não estiver configurado, fallback `/whitelist/ID_DO_SERVIDOR` do Railway.
- API persistida no mesmo banco SQLite (`DATABASE_PATH`), separada por servidor.
- Gestão por servidor: título, instruções, abertura/fechamento, mensagem de aprovação e até 12 perguntas customizáveis.
- Fila de análise na Dashboard, com opções aprovar, pedir correção ou recusar; a decisão é notificada por DM quando permitido.
- Cargo `Aprovado` ao aprovar, cargo `Pendente` opcional na inscrição, sincronização com tabela geral de aprovações.
- Notificação no fórum `whitelist_forum` se configurado (análises web permanecem na Dashboard).
- Botão **Fazer pelo site** no `/ficha painel` (republique o painel).
- Permissão `whitelist` na equipe do servidor para análise; configuração restrita a dono, subdono e administradores designados com essa permissão.

## Configuração no Railway
No serviço do BOT:
```
NEXORA_PUBLIC_URL=https://SEU-BOT.up.railway.app
NEXORA_SITE_URL=https://SEU-SITE.pages.dev
DISCORD_CLIENT_SECRET=SEU_CLIENT_SECRET
WEB_SESSION_SECRET=UMA_CHAVE_FORTE
DATABASE_PATH=/data/pontos.db
```
`NEXORA_SITE_URL` deve ser o domínio real do site. O bot mantém seu domínio próprio para OAuth e API.
O Cloudflare Pages deve manter `NEXORA_API_URL=https://SEU-BOT.up.railway.app` e, se usado, `NEXORA_PROXY_SECRET` igual ao do bot.

No Discord Developer Portal, configure a URI de redirecionamento OAuth:
`https://SEU-BOT.up.railway.app/api/auth/discord/callback`

Na Dashboard do site, selecione o servidor e abra **Sistemas → Whitelist**. Confira se os cargos **Aprovado** e **Pendente** estão vinculados nos recursos/cargos do Nexora. O bot precisa de **Gerenciar Cargos** e seu cargo deve ficar acima de `Aprovado`.
Configure o fórum de revisão pelo `/ficha configurar` e publique o painel atualizado usando `/ficha painel`.

## Publicação / deploy
**Bot:** copie os arquivos desta versão sobre os da pasta Git do bot, preservando `.git`, seu volume/banco de dados e segredos.
```
git status
git add .
git commit -m "Nexora Bot v6.61.0 - Whitelist web e sincronizacao"
git push origin main
```
**Site:** a versão correspondente é **Nexora Site v5.61.0**, em arquivo ZIP separado. Publique-a no repositório/Cloudflare do site antes de compartilhar o link. Não misture os arquivos do site com a pasta do bot.

## Testes manuais após o deploy
1. Abra o site, entre na Dashboard, selecione um servidor e acesse **Whitelist**.
2. Copie o link público e entre com uma **segunda conta que seja membro do Discord**.
3. Envie uma ficha e confira se aparece como `Aguardando` na Dashboard.
4. Peça alteração, reenvie e aprove. Confira o cargo `Aprovado` e o status do jogador.
5. Tente com usuário sem permissões Staff para confirmar que não enxerga fichas de terceiros.

### Notas de compatibilidade
- Fichas criadas pelo Discord `/ficha criar` continuam no fluxo antigo. Fichas feitas no **site** são analisadas na Dashboard, e ambas compartilham a aprovação geral e os cargos do servidor.
- Um envio não é perdido se o fórum de review estiver indisponível; ele fica salvo no banco e aparece na Dashboard.
- Sem `NEXORA_SITE_URL`, a página pública abre no domínio do bot.
- Não envie `TOKEN`, `DISCORD_CLIENT_SECRET` nem `WEB_SESSION_SECRET` ao site estático.
- Antes de fazer deploy, faça backup do banco atual no Railway. Não substitua `pontos.db` por um banco vazio.
