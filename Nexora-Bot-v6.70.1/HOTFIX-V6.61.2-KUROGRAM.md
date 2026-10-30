# Nexora Bot v6.61.2 — Hotfix do /nexora-instagram publicar

- Remove a chamada a `FileUploadBuilder.setFileTypes()` incompatível com a versão travada de `@discordjs/builders` (1.14.1).
- Mantém o formulário simples, carrossel, Reel, legenda, localização e marcações.
- Mantém a validação de extensão, MIME e tamanho das mídias em `validateQuickMedia()` depois do upload.
- Corrige o teste de regressão: o mock de FileUploadBuilder não fornece `setFileTypes` e exige que o formulário abra mesmo assim.

## Atualização via GitHub (na pasta do repositório)

```bash
git status
git add .
git commit -m "Nexora Bot v6.61.2 - Fix publicar Instagram"
git push origin main
```

Se o Railway estiver configurado para deploy a partir da branch main, o push iniciará a publicação. Não há alteração de comando, portanto `npm run deploy` não é necessário.

## Testes

`npm run check` e `npm run validate:kurogram` verificam sintaxe e testes internos. Teste a abertura do `/nexora-instagram publicar` em seu servidor após deploy.

Não é necessário atualizar o site ou o banco `pontos.db`.
