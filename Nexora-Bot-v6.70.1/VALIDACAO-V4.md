# Validação técnica — V4.0.0

Antes de empacotar esta versão foram executados:

- `npm run check`: 111 arquivos de produção sem erro de sintaxe;
- validação dos builders do Discord: 52/52 slash commands carregaram e geraram JSON válido;
- validação das novas estruturas SQL com SQLite: Economia, Empresas, Multas, Auditoria, Missões automáticas e Revisões de fichas;
- conferência do pool automático: todas as 4 categorias possuem candidatos suficientes para 4 missões fáceis, 3 médias e 2 difíceis por rotação.

O pacote final não inclui `node_modules`. No Railway, execute `npm ci` para instalar o `better-sqlite3` nativo do Linux e depois `npm run doctor` antes/depois do primeiro boot da V4.
