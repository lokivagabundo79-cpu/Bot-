# Nexora Bot v6.61.4 — Carrossel público sem mensagens privadas

## O que mudou

- Os botões **⬅️ Anterior / ➡️ Próxima** agora editam a foto **na própria publicação do canal**.
- Clicar nas setas não envia mais galeria ou mensagem privada "Só você pode ver".
- A foto visível é compartilhada: todos veem a mídia selecionada na publicação original.
- Curtidas e atualizações do post preservam a foto selecionada em vez de voltar sempre para a primeira.
- Fotos anexadas à publicação são preservadas durante as edições.
- Botões privados de versões anteriores ainda podem atualizar o post público enquanto não expirarem.
- Nenhum comando slash novo. **Não é necessário `npm run deploy`** por esta mudança.

## Atualizar bot no Railway

1. Faça backup da pasta atual e do banco persistente. **Não substitua nem apague `pontos.db`, `.env` ou o volume do Railway.**
2. **ZIP COMPLETO:** extraia `Nexora-Bot-v6.61.4-Carrossel-Publico.zip` e copie o conteúdo da pasta `Nexora-Bot-Atual` sobre sua pasta atual, substituindo os arquivos. Preserve `.git`, `.env` e o banco.
3. **HOTFIX (alternativa):** extraia `Nexora-Bot-v6.61.4-HOTFIX-Carrossel-Publico.zip` diretamente *dentro* da pasta `Nexora-Bot-Atual`, substituindo os arquivos de código incluídos. O conteúdo do hotfix não contém banco de dados.
4. Na pasta do bot, rode:

```bash
git status
git add .
git commit -m "Nexora Bot v6.61.4 - carrossel publico"
git push origin main
```

5. Espere o deploy do Railway finalizar e teste uma publicação com 2 ou mais fotos. Clique nas setas por duas contas diferentes; ambas devem ver a mudança na mensagem pública, sem mensagem individual.

## Validar localmente (opcional)

```bash
node scripts/validate-kurogram-carousel.js
node scripts/validate-kurogram-public-carousel.js
npm run validate:kurogram
npm run check
```

**Atenção:** esta correção atualiza somente o BOT. A Dashboard/Site não muda.
