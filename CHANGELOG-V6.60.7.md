# Nexora Bot v6.60.7 — Carrossel por pessoa e imagens centralizadas

## Correções do Kurogram / Instagram

- **Navegação individual**: clicar em **Próxima/Anterior** no post público abre uma galeria efêmera que só a pessoa pode ver; o post público não é alterado.
- **Navegação nas galerias privadas**: as setas atualizam somente a galeria da própria pessoa, com validação do ID do usuário.
- **Imagem pública fixa**: ao editar o post (likes/comentários/colab), a mensagem original volta a exibir a primeira mídia.
- **Controles afastados**: contador no centro da linha, setas em cada lateral, respeitando as limitações de disposição de botões do Discord.
- **Fotos verticais centralizadas ao publicar**: preenche as laterais com fundo escuro e preserva o conteúdo original, usando **sharp**.
- **Fotos horizontais/quadradas e GIFs animados**: preservados sem conversão.
- **Carregamento de mídia**: busca a URL atual dos anexos do post original para a galeria privada. Confirma a interação rapidamente para reduzir erros de timeout.
- **Publicações, Reels, colaborações, likes, comentários, local e data**: preservados.

### Importante: centralização e fotos antigas

A centralização depende da biblioteca opcional `sharp`. No diretório do bot, execute **`npm install sharp` antes do git commit**. Isso atualiza `package.json` e `package-lock.json` para que a dependência seja instalada no Railway. Sem ela, o bot continua funcionando e preserva as fotos originais, mas não aplica as margens de centralização.

A centralização é aplicada ao **enviar novas imagens**. A atualização não reprocessa anexos de posts antigos; os antigos continuam visíveis sem alterações no original. As galerias privadas funcionam inclusive nesses posts.

O Discord não disponibiliza alinhamento central e posição exata dos botões sobre a mídia via Components V2. A centralização implementada é por preenchimento da imagem, e as setas ficam distribuídas na linha **abaixo** da foto.

## Atualizar via Git + Railway

1. Faça backup do banco do Railway/volume (`pontos.db`) e substitua os arquivos do código no repositório (sem apagar `.git` ou o banco de dados).
2. No CMD ou terminal, na pasta do repositório:

```bash
npm install sharp
npm run check
npm run validate:kurogram
node scripts/validate-release-consistency.js
```

3. Para publicar:

```bash
git status
git add .
git commit -m "Nexora Bot v6.60.7 - Carrossel individual e fotos centralizadas"
git push origin main
```

Não é necessário registrar comandos novos do Discord nesta atualização; basta o deploy do código.
