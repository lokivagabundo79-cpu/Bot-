# Nexora v6.62.0 — Nexora Phone (beta)

## Novidade

Um celular interativo aberto pelo comando `/celular` usando a tecnologia oficial **Discord Activities** (`@discord/embedded-app-sdk`), hospedado pelo mesmo Railway e API do bot.

### Disponível na primeira versão

- Tela inicial de celular responsiva, com 3 temas individuais (violeta, sakura e midnight).
- Kurogram: feed, exploração e likes com sincronização da publicação pública no Discord.
- Mensagens: histórico e envio integrado à caixa de mensagens existente.
- Contatos: busca, inclusão e remoção por jogador e servidor.
- Galeria: postagens do usuário e carrossel de mídias.
- Perfil, número fictício e configurações pessoais.
- API OAuth com sessão temporária e validação de membro do servidor.

### Segurança e compatibilidade

- Não remove nem migra o banco antigo. Cria somente `nexora_phone_users` e `nexora_phone_contacts`.
- Valida cada chamada sensível com identidade autenticada e associação ao servidor.
- Mantém o default Activity Entry Point em sincronizações de comando por servidor.
- Hospedagem e compilação via `npm run build:phone` (automaticamente no `postinstall`).

### Ainda não entregue

- Banco de dinheiro do RP, chamadas, captura de mídia, notícias e publicação de fotos via Activity.
- É necessário habilitar Activities e URL Mappings no Developer Portal para teste real.

Leia o `GUIA-PHONE-v6.62.0.txt` antes de instalar.
