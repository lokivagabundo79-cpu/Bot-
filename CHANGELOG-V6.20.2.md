# NEXORA v6.20.2 — Mídia, GIF e banners de Entrada/Saída

- Entrada e saída agora possuem banners/GIFs separados: `welcomeBannerUrl` e `leaveBannerUrl`.
- O campo legado `bannerUrl` continua aceito como fallback para configurações antigas.
- A Central de Mensagens aceita GIF/PNG/JPG/WEBP por URL direta ou upload do computador.
- Uploads de mídia possuem limite de 8 MB e são enviados como attachment do Discord, preservando animação de GIF.
- URLs diretas de GIF continuam sendo usadas como imagem do embed.
- Validação do backend impede formatos e payloads inválidos.
