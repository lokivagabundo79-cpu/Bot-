# Nexora V6.6.3 — Recuperação de módulos

- Corrige a migração de servidores atualizados para V6.6.x.
- Servidores antigos que já tinham módulos ativos recuperam automaticamente o estado anterior.
- O bot copia o estado legado de `modules` para `moduleOptIn` somente quando a chave ainda não possui uma escolha explícita.
- Módulos que o administrador já desligou/ligou manualmente na V6.6 continuam respeitados.
- A migração não cria nem apaga canais, cargos ou dados.
- Após iniciar, a sincronização normal de slash commands restaura os comandos dos módulos recuperados.
