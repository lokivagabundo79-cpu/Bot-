# Nexora v6.34.1 — Auditoria Geral

- Licença comercial agora também é respeitada no runtime dos módulos, com cache curto para evitar carga excessiva no SQLite.
- Desativar um módulo remove apenas canais/cargos criados e rastreados pelo Nexora, preservando recursos manuais e compartilhados com outros módulos ativos.
- Rate limit de rotas autenticadas usa impressão do token de sessão, evitando que usuários atrás do mesmo proxy consumam o mesmo bucket.
- Proxy secret é validado antes do rate limit das rotas protegidas.
- JSON inválido retorna 400 e payload excessivo retorna 413 em vez de 500 genérico.
- Webhook usa comparação timing-safe.
- Varredura de progressão escolar passou de 1 min para 15 min configuráveis, sem atrasar promoção após pontuação.
- Exemplo de ambiente documenta proxy secret, origins, licenciamento runtime e parâmetros de deploy.
- Auditoria comercial ampliada para documentação, evitando IDs reais de clientes em pacotes.
