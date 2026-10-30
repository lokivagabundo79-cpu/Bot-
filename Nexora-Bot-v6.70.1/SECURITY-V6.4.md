# Nexora V6.4.1 — Central de Monitoramento de Segurança

A V6.4 amplia o Nexora Security com uma central privada e persistente de monitoramento.

## Estrutura automática

Ao iniciar, o bot tenta localizar ou criar, sem duplicar, a categoria `🛡️・SEGURANÇA NEXORA` com os canais:

- `🚫・bans`
- `⚠️・acoes-estranhas`
- `👁️・fique-de-olho`
- `🗑️・mensagens-apagadas`
- `💣・tentativas-nuke`

Cada canal possui um painel fixo com contador persistente. IDs, métricas e Risk Score são salvos no SQLite por `guild_id`.

## Liga/desliga geral

A aba **Segurança** do `/central` e o `/seguranca configurar` agora possuem um botão geral **Ativar/Desativar Segurança**.

Ao **desativar**:

- todas as proteções deixam de executar imediatamente;
- timers de atualização dos painéis são cancelados;
- os 5 canais de monitoramento registrados são removidos automaticamente;
- a categoria `🛡️・SEGURANÇA NEXORA` registrada também é removida;
- os IDs removidos são limpos do SQLite para impedir recriação acidental enquanto a segurança estiver desligada;
- métricas, incidentes e Risk Score permanecem salvos.

Ao **ativar novamente**, o Nexora recria/reaproveita a estrutura de monitoramento sem duplicar canais. Se o bot não tiver **Gerenciar Canais**, a segurança é ligada/desligada, mas o painel informa que a limpeza ou recriação precisa de atenção.

## Proteções e logs

- Bans: responsável, alvo, motivo e frequência recente via Audit Logs.
- Ações estranhas: alterações sensíveis em canais, cargos, permissões, webhooks, servidor e bots.
- Fique de olho: Risk Score 0–100 com redução automática de 1 ponto a cada 10 minutos sem novo evento.
- Mensagens apagadas: autor, conteúdo em cache, anexos, canal e tentativa de identificar moderador/sistema.
- Exclusão em massa: agrupada em um único log para evitar spam.
- Tentativas de nuke: autoria reconfirmada antes de punição; registra quantidade, janela, risco e resposta aplicada.
- Whitelist e dono do servidor continuam protegidos contra punição automática.

## Comandos

- `/seguranca painel`
- `/seguranca status`
- `/seguranca monitoramento acao:Instalar/Reparar`
- `/seguranca monitoramento acao:Ver status`
- `/seguranca watchlist`
- `/seguranca configurar`

A aba **Segurança** do `/central` também exibe os principais números da Central de Monitoramento.

## Permissões recomendadas do bot

Para funcionamento completo, mantenha o cargo do bot acima dos cargos que ele precisa proteger e conceda, no mínimo, `Gerenciar Canais`, `Gerenciar Cargos`, `Ver Registro de Auditoria`, `Gerenciar Mensagens`, `Banir Membros`, `Expulsar Membros`, `Ver Canais`, `Enviar Mensagens`, `Incorporar Links` e `Ler Histórico de Mensagens` conforme os módulos utilizados.

## Railway

O pacote Full não inclui `.env`, `.git`, `node_modules` nem banco local. Configure o `TOKEN` e demais variáveis pelo Railway. O `better-sqlite3` será instalado para Linux durante o build.

Como o `/seguranca` recebeu novos subcomandos, execute `npm run deploy` após publicar, ou deixe a sincronização automática de comandos habilitada no projeto.
