# NEXORA v6.18.0 — Studio

A v6.18 transforma o Dashboard em uma central completa de operação do servidor, sem aumentar a quantidade de slash commands.

## Novidades

- **Configuração inicial guiada** com presets: RP Escolar, Cidade RP, Crime RP, Fantasia, Comunidade e Personalizado.
- **Nexora Studio** com assistente de configuração em linguagem natural.
- **Marketplace de módulos** com instalação direta pelo Dashboard.
- **Backups automáticos de configuração**, intervalo configurável e backup manual.
- **CTRL Z / histórico restaurável**: snapshots antes de mudanças importantes e restauração com proteção do estado atual.
- **Dashboard operacional** com saúde, backups, alertas e atividade recente.
- **Analytics** de ações do Dashboard e eventos do Studio.
- **Diagnóstico automático** de licença, permissões, canais, cargos e vínculos quebrados, com reparo automático quando possível.
- **Sandbox** para testar ativação/desativação de módulos sem alterar o servidor real até clicar em Aplicar.
- **Central de notificações** e novidades por servidor.
- **Sistema de atualizações da NEXORA** publicado pela Administração, com opção de avisar também no Discord dos clientes.
- **Planos no Dashboard** e ativação automática de licença via webhook seguro.
- **Equipe do servidor** recebeu a permissão separada `studio` para controlar acesso a backups, diagnóstico, presets, marketplace e Sandbox.
- **Status público** integrado à Central Nexora.

## Segurança e comercial

- Nenhum ID de cliente fica hardcoded no produto.
- Licenças antigas podem ser migradas por `NEXORA_LEGACY_LICENSES_JSON`.
- Webhook de licença exige `NEXORA_LICENSE_WEBHOOK_SECRET`.
- O audit comercial agora diferencia tabelas globais legítimas de tabelas multi-servidor.

## Banco

Novas tabelas criadas automaticamente:

- `nexora_config_backups`
- `nexora_studio_notifications`
- `nexora_metric_events`
- `nexora_sandbox_configs`
- `nexora_backup_policy`
- `nexora_releases`

Nenhuma migração manual é necessária.
