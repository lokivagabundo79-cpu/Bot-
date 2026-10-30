# Nexora Bot v6.29.0 — Sistemas Secundários

Atualização focada em completar os sistemas que já existem, sem adicionar mais módulos grandes.

## Aparência universal por sistema
- Cada módulo pode ter cor principal, sucesso, atenção e erro próprias.
- Banner/GIF, thumbnail, rodapé, autor, emoji e timestamp por sistema.
- Opção de herdar o tema global ou usar uma identidade isolada.
- A camada funciona também com comandos legados por meio do pipeline de branding do Nexora.
- Imagens funcionais já presentes no embed (post, produto, personagem etc.) não são substituídas pelo banner universal.

## Tickets
- Cor HEX do painel.
- Banner/GIF e thumbnail/logo.
- Placeholder do menu.
- Prefixo dos canais.
- Texto e estilo dos botões Assumir/Fechar.
- Textos de Reabrir/Excluir.
- Mensagem personalizada de abertura e fechamento.
- Opção de mencionar a Staff.
- Timestamp configurável.
- Mantém limite opcional de 1 ticket por usuário.

## Entrada e Saída
- Cores independentes.
- Banners/GIFs independentes.
- Thumbnails independentes ou avatar do membro.
- Rodapés independentes.
- Timestamp configurável.
- DM de boas-vindas opcional e personalizável.

## Mensagens e Embeds
- Cor, autor, thumbnail, rodapé e timestamp.
- Banner/GIF por URL ou upload de arquivo.
- Botão com link opcional.
- Prévia no site antes do envio.

## Integrações
- VIP, Pontos, Advertências, Polícia e Eventos foram adaptados diretamente à nova camada visual.
- Segurança roda dentro do contexto visual do módulo inclusive em alertas/eventos monitorados.
- Os demais módulos recebem a aparência universal pelo pipeline central de embeds/respostas.

## Banco e compatibilidade
- Schema de personalização: v10.
- Configurações existentes são migradas sem wipe.
- Escritas no banco usam a configuração-base, evitando persistir por engano um tema temporário de módulo.
