# Correção do instalador Nexora

Esta versão corrige o problema em que **Configurar Servidor** criava canais e cargos de sistemas RP automaticamente.

## O que mudou

- A instalação inicial cria somente o núcleo Nexora: categoria/canais de suporte, cargos administrativos básicos e autorole.
- Módulos de RP agora são **opt-in** e não criam estrutura até serem ativados pelo administrador.
- **Reparar só ativos** mostra uma prévia e repara o núcleo + somente módulos ativados explicitamente.
- Ativar um módulo em `/customizarobot` primeiro mostra quantos cargos/canais faltam e só cria após confirmação.
- Recursos criados pelo Nexora passam a ser registrados em `nexora_managed_resources` no SQLite.
- `/central -> CTRL Z` desfaz somente a última criação automática, com confirmação e prévia do que será removido.
- `/central -> Operações RP -> Resetar instalação` continua disponível para uma limpeza completa dos recursos rastreados.
- Instalações antigas são verificadas por ID, nome e horário de criação antes de qualquer remoção, evitando apagar canais que já existiam.
- A reversão desativa módulos automáticos e autorole para impedir que os canais RP sejam recriados por um reparo posterior.

## Para corrigir um servidor que já recebeu os canais errados

1. Suba esta versão no Railway e reinicie o bot.
2. Abra `/central`.
3. Clique em **↩️ CTRL Z**.
4. Confira a prévia da última criação automática e clique em **Desfazer agora**.
5. Se quiser começar do zero, use **Operações RP -> Resetar instalação**.
6. Depois, use **Instalação -> Instalar só Nexora** para recriar somente a base Nexora.
7. Ative em `/customizarobot -> Sistemas -> Módulos` apenas os sistemas que realmente quiser usar.

A partir desta versão, **Reparar só ativos** e a ativação de módulos sempre mostram uma confirmação antes de criar recursos.
