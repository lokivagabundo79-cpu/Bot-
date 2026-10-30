# NEXORA V6.5.0 — Comandos em Painéis

## Objetivo

Reduzir a poluição no menu `/` sem piorar a experiência de jogadores/cidadãos.

## Alterações

- Novo `/staff`: concentra ferramentas administrativas em um painel guiado.
- `/advertencia` agora abre uma Central de Advertências com aplicar, consultar, remover e histórico.
- `/policia` agora abre uma Central Policial e começa pela seleção do cidadão.
- Novo `/interacao`: reúne bênção, amaldiçoar, rato frito e jogar tomate.
- `/perfil` foi preservado como comando direto, sem etapas extras.
- Ferramentas técnicas como `/customizarobot`, `/auditoria`, `/automissoes`, `/fichas` e `/vip-configurar` deixam de ser publicadas no menu `/`; continuam disponíveis dentro do `/staff`.
- Comandos vinculados a módulos desativados deixam de ser registrados naquela guild quando o modo de registro é `guild`.
- `/ajuda` mostra somente recursos disponíveis naquele servidor.
- `/central` ganhou acesso direto às Ferramentas Staff.
- Mensagens internas foram atualizadas para apontar aos novos painéis em vez de comandos ocultos.

## Compatibilidade

A lógica antiga dos comandos administrativos continua carregada internamente. O `/staff` delega as ações aos handlers existentes, reduzindo risco de regressão e preservando botões, modais, banco de dados e permissões.

## Implantação

Mantenha:

```env
COMMAND_REGISTRATION_MODE=guild
AUTO_SYNC_COMMANDS=true
```

Após atualizar, reinicie o bot. Para remover imediatamente comandos antigos já registrados no Discord, execute `npm run deploy` uma vez.
