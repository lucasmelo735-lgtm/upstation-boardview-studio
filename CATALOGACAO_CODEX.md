# Prompt para a catalogação inicial

Copie o bloco abaixo para uma sessão do Codex com acesso local ao acervo. Preencha os caminhos primeiro.

```text
Catalogue apenas os esquemas PDF e boardviews do meu acervo local para o UPStation BoardView Studio v0.5.5.

Fontes de cursos: [caminhos]
Fontes pessoais: [caminhos]
Materiais de entrada: [caminhos]
Pasta da biblioteca organizada: [caminho separado das fontes]
Repositório do aplicativo, se disponível localmente: [caminho], branch develop-v0.5.

Leia AGENTS.md, LIBRARY_SPEC.md e os schemas JSON do projeto. Trabalhe na primeira etapa somente em leitura nas fontes. Inventarie extensão, bytes, data de modificação e SHA-256. Registre erros de acesso em separado. Compare com o inventário anterior, quando houver, e indique adições, mudanças e remoções confirmadas. Mantenha registros de fontes indisponíveis.

Identifique categoria, código de placa, fabricante, revisão e modelos comerciais compatíveis quando houver evidência observada. Categoria e código são obrigatórios para confirmação; os outros campos são opcionais. Separe pistas de nome de arquivo das identificações confirmadas. Mantenha casos ambíguos sem classificação. Agrupe duplicatas exatas por SHA-256. Ignore BIOS, firmware, BIN, ROM e arquivos compactados; não indexe, organize ou mova esses materiais. Use os módulos locais para indexar referências, NETs e texto de PDFs. Preserve os nomes e referências originais. Relacione dados de geometria e registros técnicos pelo hash da placa. Não infira fatos elétricos a partir de nomes e coincidências de texto.

Entregue um resumo curto e um plano de cópia com origem, destino, SHA-256 e evidência. Deixe tudo que envolva cópia para depois da minha confirmação. Se eu aprovar, verifique de novo os hashes, crie apenas destinos novos e registre a procedência. Preserve os originais, as medições, os mapas de aliases, os roteiros e as anotações existentes. Não envie materiais, conteúdo textual dos documentos, caminhos ou inventários privados ao GitHub nem para APIs externas. Gere o relatório detalhado localmente e mantenha a conversa restrita a contagens, problemas e decisões.
```

## Atualização para o ciclo v0.5.9
As regras do prompt histórico acima não devem ser usadas para gravar manifestos novos. Leia a especificação vigente layout 3 no fim de LIBRARY_SPEC.md. O utilitário local genérico de revisão (Node 24, dependências instaladas, PDF.js preparado) utiliza o mesmo índice e motor de propostas do Studio:
```powershell
node scripts/catalog-review.mjs "D:\Acervo" "E:\Revisao" 0 5
```
Pastas existentes e disjuntas; report/cache ficam em Revisao. Últimos argumentos: página inicial (20 grupos por página) e quantidade de páginas (1–50). Ctrl+C cancela a varredura quando possível e preserva cache; não apaga originais. Códigos fora das famílias inicialmente reconhecidas, conflitos, imagens sem texto e arquivos não identificados exigem revisão manual. A CLI não autoriza cópias, não altera manifestos e não envia dados. Para organizar, abra a biblioteca desktop, atualize catálogo, revise grupos e confirme o plano. Os relatórios são privados e não devem ser versionados.

## Organização local com aprovação e retomada (v0.5.9)
Use uma cópia atualizada de `develop-v0.5`, Node 24, dependências instaladas e `npm run prepare:pdf`. Crie previamente as três pastas reais; trabalho deve ficar fora da fonte/destino. Para aderir a uma estrutura existente sem copiar arquivos, use a mesma pasta como fonte e destino. Para organizar material disperso, use fonte e biblioteca separadas. O programa não move nem apaga originais.

```powershell
node scripts/catalog-organize.mjs plan "D:\Acervo" "E:\Biblioteca_UPStation" "F:\Revisao" 0 1 both
```

O comando atualiza o catálogo, verifica evidência e produz um relatório privado `plan-*.json` com SHA-256 e propostas completas. Os últimos argumentos são página inicial, número de páginas (1–10) e escopo `files`, `archives` ou `both` (20 grupos de arquivos/50 compactados por página). Lotes sucessivos reutilizam cache e inventário; Ctrl+C interrompe com progresso preservado. Arquivos sem classificação, variantes conflitantes e limites de compactados ficam na lista de revisão. Não confirme por nome sozinho; confira os documentos e destinos, incluindo casos de zero cópias para adesão.

Depois de o técnico revisar expressamente o relatório inteiro, execute (substitua o nome e SHA reais fornecidos pelo comando):
```powershell
node scripts/catalog-organize.mjs apply "D:\Acervo" "E:\Biblioteca_UPStation" "F:\Revisao" plan-DATA.json SHA256_DO_RELATORIO
node scripts/catalog-organize.mjs status "D:\Acervo" "E:\Biblioteca_UPStation" "F:\Revisao"
node scripts/catalog-organize.mjs resume "D:\Acervo" "E:\Biblioteca_UPStation" "F:\Revisao"
```

`apply` confere o hash do relatório, revarre incrementalmente, reconstrói os planos pelos IDs/hashes e só então registra a aprovação na fila. `resume` executa apenas planos já aprovados, um por vez; pare com Ctrl+C. Conflito bloqueia o item, preserva os demais; gere e aprove nova proposta para revisar o caso. Não exporte a pasta de trabalho, inventários, relatórios ou documentos para GitHub, APIs ou conversas públicas. O Studio reconhece os manifestos físicos layout 3 ao atualizar o catálogo.
