# Nexora Bot 6.72.0 — Clubes, Jornalismo, Esportes e Whitelist

## Entregue

- Clubes: **fórum de propostas existente preservado**, vitrine oficial derivada exclusivamente de propostas `APROVADA`, banner/logo/descrição/recrutamento configuráveis por servidor e tentativa de atualização do post Discord original.
- Jornalismo: banco persistente, rascunhos, edição, submissão, aprovação separada de autoria, pedido de alterações, histórico de versões no banco, publicação em canal de texto configurado, proteção de publicação concorrente; `/jornalismo ultimas`, `/jornalismo ler` e `/jornalismo escrever` com formulário privado.
- Esportes: cadastro por usuário/modalidade/servidor, temporadas históricas, lançamentos com ID de operação único, placar/resumo, pontos por participação/vitória/MVP e ranking isolado por temporada. `/ranking-atletas geral`, `/ranking-atletas modalidade`, `/ranking-atletas perfil`.
- Integrações: novos módulos `journalism` e `sports` no Editor de Sistemas, estilos aplicados aos embeds do Discord; evento pode gerar rascunho de matéria esportiva.
- Whitelist: configuração do fórum de fichas para exibição em **lista** em vez de galeria repetitiva; preservação dos tópicos, fotos e decisões. A interface nativa do fórum Discord não admite redesign arbitrário.
- Segurança: tabelas adicionais sem apagar as antigas, escopo `guild_id` nas leituras/gravações, checagem de autorização no backend para edições, validação de URLs HTTPS, histórico de auditoria e fluxo de revisão editorial.

## Configuração

- Ative os módulos **Nexora News** e **Ranking de Atletas** no Editor de Sistemas, se estiverem desativados.
- Em Jornalismo, selecione o canal onde as matérias aprovadas serão publicadas.
- Em Administração de Equipe, atribua as permissões `journalism` e `sports` somente às pessoas autorizadas.
- Registre os novos comandos slash com a sincronização automática já existente ou, no ambiente que possui `TOKEN` e `CLIENT_ID`, com `npm run deploy`.
- Faça backup do volume/banco de produção no Railway antes de implantar. Não copie bancos de teste para produção.

## Testes e limites

Passou: suíte estática (inclui Kurogram), sintaxe JS, validação estrutural de módulos, compatibilidade de versões, integridade de assets da Dashboard e teste de esquema/consultas em SQLite temporário. **Não** foram executados login real, envio no Discord real, eventos simultâneos reais nem migração do banco de produção.

**Pendências para próximas versões:** edição colaborativa avançada de matérias, comentários/analytics públicos, calendário de competições, editor personalizado de pontuação, automações de premiação e testes de integração live. Não estão incluídos neste pacote.
