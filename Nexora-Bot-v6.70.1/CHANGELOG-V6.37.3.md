# Nexora v6.37.3 — Kurogram Admin restaurado + Dashboard

## Discord
- Restaurados à superfície de slash commands os comandos administrativos do Kurogram.
- `kurogram-admin` e `kurogram-likes` deixam de ficar ocultos pelo agrupamento de ferramentas da Staff.
- A sincronização continua respeitando o nome configurado por servidor (padrão Nexora: `nexora-instagram-admin` e `nexora-instagram-likes`).
- O painel `/staff` continua podendo abrir as mesmas ferramentas.

## Dashboard Admin
- Nova área **Kurogram • Admin** dentro da Administração Nexora.
- Seleção de servidor e busca de perfil por username, nome ou Discord ID.
- Visualização de perfis, publicações, likes, seguidores e métricas do servidor.
- Perfil: adicionar likes, remover likes, definir total, zerar total exibido e voltar ao cálculo automático.
- Perfil: exclusão completa com confirmação, limpeza dos registros e tentativa de remover posts/tópicos publicados no Discord.
- Publicação: consulta por ID, adicionar/remover likes manipulados, definir total exibido e zerar likes manipulados.
- Alterações de post tentam atualizar imediatamente a mensagem pública no Discord.

## Segurança e auditoria
- Todas as novas rotas usam a autenticação da área Admin da Nexora no backend.
- Ações são gravadas no histórico administrativo.
- Quando há canal de logs sociais configurado, a alteração também gera log no Discord.

## Estabilidade
- Adicionado `.env.example` sem segredos para manter o smoke test consistente com o runtime.
- Release validada como Bot v6.37.3 + Site v5.14.2.
