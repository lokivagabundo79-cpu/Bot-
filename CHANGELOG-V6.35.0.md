# Nexora v6.35.0 — Organizações

## Novo módulo: Organizações
Central unificada para gangues, grupos, clubes, raças, facções, equipes, famílias, guildas e organizações personalizadas.

### Gestão
- Identidade: nome, sigla, descrição, lore, status, recrutamento, visibilidade e capacidade.
- Liderança: líder, vice-líder e orientador, com validação para não repetir a mesma pessoa.
- Hierarquia interna configurável e cargos padrão Líder, Vice-líder, Membro e Recruta.
- Gestão de membros, personagem, status, pontos internos, observações e histórico.
- Limite de capacidade aplicado no backend.
- Transferência de liderança rebaixa corretamente o antigo líder e sincroniza o cargo de líder no Discord.

### Missões / Quests
- Diária, semanal, especial, história, evento e progressiva.
- Dificuldade, recompensa, progresso, meta, prazo, repetição e banner.
- Conclusão e histórico por organização.

### Mídia
- Logo, banner, GIF, thumbnail e galeria de imagens/vídeos por URL.
- Preview visual na Dashboard.
- Publicação de apresentação da organização em embed no Discord.

### Recrutamento
- Candidaturas pendentes/em análise/aprovadas/recusadas.
- Aprovação adiciona o membro e sincroniza o cargo configurado no Discord.

### Permissões e segurança
- Dono/equipe Nexora gerenciam a central conforme a permissão `organizations`.
- Líder/vice-líder recebem acesso limitado apenas à própria organização.
- Líder não pode criar/arquivar organizações nem trocar os vínculos administrativos protegidos.
- Todas as ações importantes geram logs internos e auditoria web.
- URLs, cargos, canais e usuários são validados antes de salvar.

### Migração
- Importação não destrutiva das gangues e clubes legados.
- O sistema antigo não é apagado durante a importação.

### Compatibilidade preservada
- Theme Engine v2 / Site v5.11.1 mantido e atualizado para v5.12.0.
- Component Router v6.34.2 preservado.
- Hotfix de rotas `/painel` preservado, sem redirects cíclicos.
