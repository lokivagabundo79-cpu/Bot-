# Nexora v6.38.0 — Foundation / Estabilidade Operacional

Esta versão consolida o ciclo de estabilização em cima da base v6.37.5.

## Central Operacional Nexora
- endpoint administrativo com todos os servidores conectados;
- saúde por servidor, licença, quantidade de módulos e onboarding;
- versão do bot/site, memória, heap, ping, uptime e PID do processo;
- erros recentes desde o boot com código de erro;
- ações administrativas: diagnosticar, sincronizar, reparar e criar backup;
- acesso de suporte global para administradores Nexora autorizados, sem depender de estar no servidor pelo OAuth.

## Diagnóstico profundo
O botão **Verificar servidor** agora também confere:
- SQLite `quick_check`;
- canais e cargos faltando;
- vínculos de canais e cargos apagados;
- cargo VIP;
- canal principal do Kurogram;
- catálogo de Organizações;
- comandos realmente registrados na guild do Discord;
- licença, permissões do bot e módulos ativos.

## Auto-reparo
O reparo automático foi centralizado em uma única rotina usada pela Dashboard e pela Central Nexora. Ela reconcilia módulos, canais, cargos, comandos e o catálogo de Organizações, registrando avisos sem esconder falhas parciais.

## Operação segura
- snapshot antes de reparos;
- auditoria para diagnóstico, sync, reparo e backup feitos pela equipe Nexora;
- erros 500 agora recebem um `errorId` e entram no histórico recente do runtime;
- dados sensíveis de contexto são redigidos no coletor de erros.

## Compatibilidade
Nenhuma tabela antiga foi removida e nenhum wipe é executado na atualização.
