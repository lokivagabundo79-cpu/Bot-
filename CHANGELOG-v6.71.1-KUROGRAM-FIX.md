# Nexora Bot v6.71.1 — correções do Kurogram

## Código corrigido
1. `commands/kurogram.js`: removido `FileUploadBuilder.setFileTypes('image')` do formulário legado **Mais opções**. Versões utilizadas do builder podem não expor esse método. A validação do tipo da mídia permanece no servidor.
2. Formulário legado **Mais fotos**: rejeita arquivos não-imagem com mensagem clara em vez de descartá-los silenciosamente.
3. `refreshInteractionPost` e `refreshMessagePost`: preservam o índice da mídia atual ao atualizar um card Components V2, em vez de voltar à página 1 após reação ou edição externa.

## Testes e compatibilidade
- `scripts/validate-kurogram-current.js`: novo teste de regressão, executando funções reais isoladas com dublês de Discord: modalidades de publicação, 1–5 fotos, Reel, limites, modal **Mais opções**, ações do post, navegação, anexos, preservação da página e contratos de colaboração.
- Testes antigos contraditórios foram preservados em `scripts/legacy-kurogram/`, não executados como suíte atual. O carrossel público e a interface atual foram **mantidos**; não foi introduzida galeria privada.
- `npm run validate` e `npm run validate:package` passaram localmente. Validação com Discord, banco SQLite real, OAuth e Railway **não foi realizada**.
- Versão do bot atualizada para `6.71.1`; Dashboard permanece em `5.63.0` e é compatível. Nenhuma nova dependência ou migração.

## Implantação
Atualize somente a pasta Git do bot, preservando `.git`, `.env`, `node_modules`, `data/` e bancos SQLite. Faça backup antes de qualquer publicação. Confira o diff, faça commit e `git push origin HEAD`. Não há comando slash novo nesta atualização, então não é necessário registrar comandos por conta deste patch.

Não houve deploy nem alteração de dados de produção nesta entrega.
