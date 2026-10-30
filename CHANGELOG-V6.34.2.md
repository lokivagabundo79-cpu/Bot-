# Nexora v6.34.2 — Component Router Hotfix

- Corrige falso “sistema desativado” em botões, menus e modais de módulos ativos.
- Kurogram, Fichas, Perfil, Diário e demais componentes agora são roteados pelo namespace do `customId` antes da verificação do módulo.
- Um módulo desativado não pode mais bloquear componentes pertencentes a outro sistema.
- Mantém o bloqueio real quando o módulo dono do componente está de fato desativado.
- Adiciona validação estática para impedir regressão do roteamento.
