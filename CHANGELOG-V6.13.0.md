# Nexora v6.13.0 — Logs centralizados

- Um único canal privado `📜・logs-nexora` passa a receber os logs do bot.
- Tickets, segurança, economia, empresas, aprovações, delinquência, mensagens, social, polícia e auditorias reutilizam o mesmo canal.
- O instalador deixa de criar canais de log separados por módulo.
- Chaves antigas (`ticket_logs`, `security_logs`, etc.) continuam compatíveis e apontam para o canal central.
- Canais antigos já existentes não são apagados automaticamente para preservar histórico.
