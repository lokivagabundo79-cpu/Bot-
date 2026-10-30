# NEXORA V6.3.2 — Instalação segura + CTRL Z

- Adiciona **↩️ CTRL Z** na `/central` para desfazer a última criação automática.
- Cada lote novo de canais/cargos recebe um `operation_id` persistente no SQLite.
- O CTRL Z remove somente recursos criados pelo Nexora naquela operação; recursos reaproveitados não são removidos.
- Instalações antigas podem ser reconhecidas a partir de `managedChannels`/`managedRoles`, validando ID, nome e horário de criação.
- Ativação de módulos agora exige confirmação e mostra quantos recursos serão criados.
- **Reparar só ativos** exige confirmação e não ativa sistemas novos.
- `/start reparar` também ganhou prévia/confirmacão.
- A tela inicial deixa explícito que **Instalar Base Nexora** não cria canais de RP.
- O reset completo limpa o histórico de CTRL Z para evitar ações antigas/confusas.
