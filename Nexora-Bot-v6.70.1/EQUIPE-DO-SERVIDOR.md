# Equipe do servidor — NEXORA 6.11

O Dashboard Web agora permite autorizar pessoas por servidor, sem dar acesso à Administração comercial global do Nexora.

## Quem entra automaticamente

- Dono real do servidor Discord: acesso total.
- Responsável definido em `customer_discord_id` da licença: acesso total, desde que ainda esteja no servidor.
- Equipe interna do Nexora autorizada pelo `NEXORA_MASTER_OWNER_ID` ou por proprietários cadastrados no painel global: acesso total de suporte quando também estiver no servidor.

Ter apenas `Administrador` ou `Gerenciar Servidor` no Discord **não libera o Dashboard Web automaticamente**. O dono precisa autorizar a pessoa na aba **Equipe do servidor**.

## Funções

- **Subdono**: todas as áreas e gerenciamento da equipe por padrão.
- **Administrador**: Sistemas, Autorole, Segurança, Tickets, Entrada & Saída e Personalização.
- **Moderador**: Autorole, Tickets e Entrada & Saída por padrão.
- **Visualizador**: somente leitura.

As permissões podem ser alteradas individualmente ao adicionar ou editar a pessoa.

## Segurança

As permissões são verificadas na API, não apenas escondidas no HTML. Cada alteração feita pelo site gera registro na auditoria do servidor.

A pessoa precisa continuar sendo membro do servidor Discord. Se sair do servidor, perde o acesso ao painel mesmo que continue cadastrada na tabela de equipe.
