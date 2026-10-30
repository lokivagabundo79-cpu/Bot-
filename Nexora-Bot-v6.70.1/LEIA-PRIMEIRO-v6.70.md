# Nexora Phone v6.70.0 — atualização incremental

**Base de código:** Nexora v6.62.0 (cópia local). A atualização não foi aplicada ao Railway nem testada com contas reais do Discord.

## Implementado nesta entrega

- Correção integrada de incorporação da Discord Activity e /api/phone/config pública, sem desativar proteção global nas demais rotas.
- Home com grade ampliada de aplicativos, ícones SVG próprios, design melhorado, navegação, estados de carregamento e tema existente.
- Kurogram: mídia com aspecto preservado, carrossel com toque/setas e indicadores, player HTML5 quando suportado, fallback em caso de arquivo inválido e recuperação de anexo/thumbnail a partir de mensagem original do Discord, quando disponível.
- Kurogram: comentários autenticados e persistidos no banco original, notificações de novos comentários, curtidas, publicações salvas e perfil público com seguir/deixar de seguir, respeitando solicitação em conta privada.
- Notificações reais do banco Kurogram com marcação de leitura (sem dados simulados).
- Organização: leitura de organizações existentes da Dashboard, com filtro de visibilidade por membro/staff.
- Agenda: mostra eventos existentes de RP e permite criar/excluir compromissos próprios.
- Notas: CRUD básico com dados salvos, fixação, limite de 100, isolamento por servidor e conta.
- Mensagens: usa o banco real de Kurogram e notifica o destinatário; não acessa DMs pessoais do Discord.
- Novas tabelas SQLite criadas automaticamente (IF NOT EXISTS): nexora_phone_notes, nexora_phone_appointments, nexora_phone_saved_posts.
- Versão atualizada em package.json / package-lock.json / config/product.js para 6.70.0.

## Ainda não concluído

- Persistência **per personagem** (hoje por usuário Discord e servidor); exige configuração do sistema de personagens existente.
- Upload/publicação pelo celular, Stories/Reels próprios, grupos de mensagens, push em tempo real, administração do Phone pela Dashboard.
- Nexora Pay, Mapas e Notícias como apps completos; não foram criados botões sem funcionalidade.
- Armazenamento próprio e permanente de fotos/vídeos: a recuperação funciona somente se o bot encontrar mídia na mensagem original e o Discord ainda disponibilizar o arquivo. Não garante recuperação de URLs expiradas.
- O Kurogram já suporta até 5 mídias por post; ampliar para 10 demanda migração/testes do fluxo de publicação original.
- Não há testes end-to-end no Discord, Railway, carga/performance ou reprodução real de mídias.

## Instalação segura (patch)

1. Faça backup da pasta Nexora-Bot-Atual e do banco. Confirme que usa a v6.62.0 com hotfix anterior.
2. Extraia o ZIP de atualização em uma pasta temporária.
3. Copie `aplicar-nexora-phone-v6.70.js` e a pasta `update-files` para a raiz de Nexora-Bot-Atual.
4. Abra o CMD nessa raiz e execute `node aplicar-nexora-phone-v6.70.js` (somente confere hashes e arquivos, não altera nada).
5. Se não houver divergências, execute `node aplicar-nexora-phone-v6.70.js --apply`.
6. Execute `npm run validate:phone` e `npm run build:phone` (precisa de acesso ao npm para instalar dependências).
7. Confira git status/diff antes de `git add .`, para evitar incluir backups/arquivos sensíveis, e depois envie o commit ao Railway.
8. Reinicie `/celular` no Discord e teste funções reais.

### Comandos para publicar após a atualização

```cmd
npm run validate:phone
npm run build:phone
git status
git add systems/web/server.js systems/web/phone-routes.js systems/web/phone-activity/src/main.js systems/web/phone-activity/src/style.css scripts/validate-phone-v670.js package.json package-lock.json config/product.js .gitignore CHANGELOG-NEXORA-PHONE-v6.70.0.md
git commit -m "Nexora Phone v6.70.0"
git push origin main
```

**Não há novo slash-command:** não é necessário `npm run deploy` para esta atualização.

### Railway

A compilação do frontend é feita por `postinstall` (`build:phone`). Use o serviço do bot configurado com `CLIENT_ID` e `DISCORD_CLIENT_SECRET` como antes. Garanta persistência do `DATABASE_PATH` em volume ou armazenamento durável; não coloque `.env` ou tokens no Git.

### Validações disponíveis

- `node --check` das APIs e do frontend: OK.
- `npm run validate:phone`, `npm run validate:release`, `npm run validate:kurogram`: OK na cópia local.
- Schema SQLite criado e testado em banco em memória: OK.
- `npm run build:phone`: não concluído neste ambiente; o download das dependências do npm expirou.
- `npm run validate:static`: parou na validação de VIP da Dashboard porque o pacote analisado contém somente o bot e não inclui `dashboard.html` e `assets/dashboard.js`.
- Testes em Discord/Railway reais: não executados.
