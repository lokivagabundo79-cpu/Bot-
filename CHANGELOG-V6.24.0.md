# Nexora Bot v6.24.0 — Command Rename Fast

- A Dashboard agora usa uma rota **rename-only** para nomes de slash commands.
- Alterar um nome faz somente PATCH no comando realmente renomeado.
- Não compara/republica descrições, opções ou permissões dos demais comandos.
- Nenhum comando novo é criado pela tela de Identidade & Comandos.
- Aliases globais antigos podem ser limpos em um único bulk overwrite vazio, sem consumir a cota diária de creates.
- Mantém o hotfix de aliases antigos da v6.23.9.
- Verificação final continua conferindo o estado real da guild no Discord.
