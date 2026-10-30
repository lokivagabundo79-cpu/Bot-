# Nexora Bot v6.41.0 — Painel de Propostas de Clubes

## Novo `/clube painel`
- Publica um painel para jogadores enviarem propostas de novos clubes.
- Formulário com nome do clube, proposta, IDs das roupas, logo e informações extras.
- Solicitações são persistidas no SQLite.
- Staff recebe a proposta em canal privado com botões **Aprovar** e **Recusar**.
- Recusa exige motivo em modal.
- Autor recebe DM automática com o resultado.
- Aprovação cria automaticamente uma apresentação no fórum configurado.
- Proteção contra análise dupla e proposta pendente duplicada do mesmo autor/nome.

## Configuração
- `/clube configurar canal_staff:#canal forum:#forum`
- `/clube painel [canal] [canal_staff] [forum]`
- Os canais informados em `/clube painel` também ficam salvos para os próximos usos.

## Correção incluída
- Corrigida declaração duplicada de `const action` em `commands/clubes.js` que podia impedir o carregamento do módulo.
