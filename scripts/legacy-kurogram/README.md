# Testes históricos do Kurogram

Estes arquivos foram preservados como referência de versões anteriores, mas **não são mais testes válidos da interface atual**. Eles codificam expectativas mutuamente incompatíveis (carrossel público versus carrossel privado, publicação direta com parâmetros versus formulário), além de exigir menus/fluxos que o usuário posteriormente reverteu.

O teste ativo `scripts/validate-kurogram-current.js` verifica o fluxo presente em `commands/kurogram.js`, com verificações de comportamento dos builders e handlers em ambiente simulado, mais checagens de contratos.

**Limite importante:** nenhum desses testes substitui testar com um bot conectado ao Discord, um banco real e uma conta de usuário; não declarar 100% de estabilidade de produção por aprovação de testes locais.
