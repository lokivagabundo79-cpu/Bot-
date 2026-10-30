# Nexora v6.23.7 — Command Sync Timeout Fix

- A sincronização de slash commands da Dashboard não usa mais a fila REST interna do discord.js.
- Publicação por HTTP direto na API v10 do Discord com timeout real de 12s.
- Rate limit 429 passa a retornar uma mensagem clara com tempo de espera quando disponível.
- Uma tentativa curta de retry é feita apenas quando o Discord pede até 5s de espera.
- Mantém a trava por guild para impedir duas sincronizações simultâneas do mesmo servidor.
- Compatível com o Site v4.9.4.
