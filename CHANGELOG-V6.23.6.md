# Nexora Bot v6.23.6 — Command Sync REST Fix

- Sincronização usa a rota REST de guild diretamente.
- Cada clique faz apenas um PUT no Discord; verificações posteriores usam GET.
- Fila por servidor impede syncs concorrentes do boot, módulos e Dashboard.
- Erros da API do Discord retornam código/HTTP e detalhes de validação.
- Mantém `/rpstatus` com ON RP, LIVRE e OFF RP.
- Mantém a trava anti-wipe.
