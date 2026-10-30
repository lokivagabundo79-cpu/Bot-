# Nexora V6.5.3

## Correções

- O `/ticket painel` não envia mais banner/imagem separada. O atendimento fica somente com embed + menu.
- O botão **Segurança** da `/central` agora abre a Central de Segurança real, com status das proteções e da estrutura de monitoramento.
- A Segurança agora pode ser ativada/desativada pela Central. Ao ativar, instala/repara os canais privados de monitoramento; ao desativar, remove apenas a estrutura registrada pelo sistema.
- Central privada de monitoramento conectada: bans, ações estranhas, fique de olho, mensagens apagadas e tentativas de nuke.
- Anti-Nuke/Anti-Raid/Anti-Link/Anti-Spam passam a ser registrados no runtime do bot no `index.js`.
- Logs de mensagens apagadas e exclusões em massa foram conectados aos eventos do Discord.
- Risk Score/watchlist e métricas da segurança agora possuem persistência no SQLite.

## Observação de deploy

Com `AUTO_SYNC_COMMANDS=true`, reiniciar/redeployar o serviço no Railway sincroniza os comandos automaticamente.
