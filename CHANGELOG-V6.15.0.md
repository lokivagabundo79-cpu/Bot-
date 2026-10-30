# Nexora v6.15.0 — Central de Mensagens

## Novo comando `/mensagem`

- Escolha o canal de destino direto no comando.
- Um modal pede **título**, **conteúdo** e **imagem/GIF por URL**.
- O Nexora mostra uma **prévia privada** antes de publicar.
- Botões de **Enviar mensagem** e **Cancelar** evitam disparos acidentais.
- O envio respeita a cor principal e o rodapé configurados no servidor.
- Validação automática das permissões `Ver canal`, `Enviar mensagens` e `Incorporar links`.

## Dashboard

A API do bot ganhou a rota segura `POST /api/guild/:guildId/messages` para a nova aba **Mensagens** do site.

- Validação da licença e da permissão individual `messages`.
- Publicação somente em canais de texto/anúncios válidos.
- Registro em auditoria com canal, mensagem e título.
- Suporte a imagem ou GIF por URL.
