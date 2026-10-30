# Nexora Bot v6.60.8 — Publicação expressa (Instagram)

**Só um formulário:** `/nexora-instagram publicar` abre direto a janela do Discord.

- **Fotos ou vídeo**: 1 foto → foto; 2 a 5 fotos → carrossel; 1 vídeo → Reel.
- **Legenda**, **local** e **marcar pessoas** são opcionais.
- Sem 14 argumentos no comando, tela de escolha, rascunho ou prévia de confirmação.
- Continua funcionando: carrossel individual, colaboração, verificado, comentários, likes e demais ferramentas já disponíveis.
- A publicação só acontece ao enviar a janela; erros aparecem numa mensagem privada.
- Necessário Discord compatível com upload de arquivos em modais (biblioteca `discord.js` atualizada).

**Subir pelo GitHub:**

```bash
git status
git add .
git commit -m "Nexora v6.60.8 - Publicacao expressa e formulario simplificado"
git push origin main
npm run deploy
```

Execute `npm ci`, `npm run check` e `npm run validate:kurogram` antes do push para validar localmente.
