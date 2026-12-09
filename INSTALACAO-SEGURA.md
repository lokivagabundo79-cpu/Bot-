# Nexora OS — Instalação segura (Altare + Cloudflare)

## Antes de qualquer cópia

1. Faça backup **externo e íntegro** da instância atual, incluindo código, `data/pontos.db` e possíveis arquivos `-wal`/`-shm`, além de `data/news-media`.
2. Verifique a versão e as alterações de produção contra o pacote. A base completa utilizada nesta entrega começou em 6.73.0 e recebeu News Studio 6.75.2; **não substitua modificações mais novas sem mesclar**.
3. Jamais envie `.env`, tokens, credenciais ou bancos ao GitHub/Cloudflare. O ZIP do bot não contém `.env` nem banco.

## Bot / Altare — primeiro

- Pare o bot. Descompacte `Nexora-OS-Bot-v6.76.0.zip` numa pasta de revisão; compare com seus arquivos atuais, e só então incorpore os arquivos de código.
- Preserve sua configuração `.env`, o volume `data`, o diretório de mídia e os arquivos de banco já existentes.
- Caso o host ainda não tenha suporte ao renderer do Jornalismo, instale `sharp` no ambiente que executa o bot:

```bash
npm install sharp@0.33.5 --save
```

- Se o bootstrap do seu bot usa ngrok, confirme se `@ngrok/ngrok` está instalado, seguindo sua configuração atual.
- Execute, na pasta principal do bot, os testes locais de consistência e sintaxe:

```bash
npm run check
npm run validate:release
npm run validate:os
npm run validate:smoke
npm run validate:deep
```

> `validate:release` e `validate:os` verificam os assets do site apenas quando a pasta do site está disponível ao lado do bot ou via `NEXORA_SITE_ROOT`. Na Altare, rode esses testes completos numa cópia local contendo ambos os projetos.

- Reinicie a instância pelo procedimento normal. Observe o console e confirme os comandos `/ajuda` e `/central`, o Kurogram e o Jornalismo. Não é necessário registrar novos slash commands apenas pelas alterações desta entrega.

## Site / Cloudflare — depois

- Extraia `Nexora-OS-Site-v5.67.0.zip` em uma pasta nova. Os arquivos precisam estar **na raiz** do deploy (`index.html`, `dashboard.html`, `painel.html`, `_worker.js`, `assets/`).
- Confira que Cloudflare possui `NEXORA_API_URL` apontando para a origem **HTTPS válida** e `NEXORA_PROXY_SECRET` idêntico ao segredo do backend. Não cole segredos em arquivos públicos.
- Execute no terminal da pasta extraída:

```bash
npx wrangler pages deploy . --project-name nexora-site --branch main
```

- Abra `/dashboard` e `/painel`, atualize com Ctrl+Shift+R, e teste Ctrl+K, transição entre seções, Reporter/News Studio, Jornalismo > Excluir/Arquivar, permissões, logout e login.

## Validação funcional obrigatória em servidor de testes

1. Login Discord, seleção de guild, troca de guild sem vazamento de dados.
2. Editor de Sistemas: atualizar módulo, recarregar e conferir persistência.
3. Jornalismo: criar rascunho, publicar imagem, arquivar, restaurar, excluir uma matéria, excluir em lote e confirmar mensagem Discord/portal.
4. Organizações, Clubes, Turmas, Enfermaria, Tickets, VIP, Whitelist, Punições, Kurogram e Nexora Phone com diferentes permissões.
5. Testar rollback **do código** se houver regressão. Nunca restaure banco antigo por cima de um novo sem avaliar migrações e integridade.

**Limite da entrega:** trabalho local. Nenhuma publicação Altare/Cloudflare foi executada daqui, e o site em produção não pôde ser acessado para verificação externa.
