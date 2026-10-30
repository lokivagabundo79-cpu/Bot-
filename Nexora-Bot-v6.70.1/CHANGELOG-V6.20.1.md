# NEXORA v6.20.1 — Hotfix de confirmação do Wipe

- Corrige a confirmação do nome do servidor no Dashboard de Wipe.
- A validação agora normaliza Unicode, espaços repetidos/NBSP e caracteres invisíveis comuns antes de comparar.
- A mesma validação é aplicada no backend para wipe e restauração de backup.
- A proteção continua exigindo o nome do servidor e mantendo backup automático antes do wipe.
