# UPStation BoardView Studio v0.5.18 — Diagnósticos dinâmicos

Especificação de portabilidade: upstation-technical/v1 (extensão retrocompatível). O formato técnico, a identidade SHA-256 e a associação dos pads permanecem iguais; v0.5.18 adiciona metadados opcionais de organização. Não transforme um palpite em valor elétrico de referência.

## Arquivo e vínculo

- Nome recomendado: Metodos_Diagnostico.json, com sufixos permitidos (por exemplo, Metodos_Diagnostico_Start.json e Metodos_Diagnostico_Erros.json).
- Ao lado do boardview original, na pasta do equipamento, quando aberto pela biblioteca. Também é possível importar manualmente em Configurações > Gerenciar dados técnicos > Importar material técnico.
- Envelope: schema = "upstation-technical/v1"; board.sha256 = SHA-256 hexadecimal minúsculo do arquivo de boardview original (64 caracteres). Não use hash do esquema PDF ou do JSON.
- methods é uma lista opcional de até 1.500 métodos. corrections, repairs, profiles e removed continuam opcionais e conservam o formato anterior. Importar um arquivo com somente methods não apaga as demais listas. Não inclua resultados de serviços/medições observadas nos métodos de referência.

## Campos de cada método

| Campo | Tipo | Obrigatório | Uso |
|---|---|---|---|
| id | string até 200 | Sim | Identificador estável e único dentro da placa; não renomear ao reorganizar. |
| version | inteiro positivo | Sim | Incremente para atualizar o mesmo ID. |
| title | string até 200 | Sim | Nome oficial do roteiro; também é o nome na lista quando não há apelido. |
| kind | "symptom", "start" ou "circuit" | Sim | Defeito, START ou Circuitos. |
| order | inteiro 0–1000000000 | Não | Menor primeiro; sem order vem depois dos explícitos, na ordem da lista JSON. Empates mantêm a ordem atual do catálogo. |
| diagnosis | objeto ou false | Não | Presença/organização na aba Defeito. Consulte a tabela abaixo. |
| symptom | string até 5.000 | Não | Sintoma técnico pesquisável. |
| partNumber, platform, circuit | string até 200 | Não | Metadados de pesquisa, não alteram a posição na lista. |
| steps | array com 1–300 etapas | Sim | Sequência ordenada de testes. |
| routes | array de IDs antigos | Não | Compatibilidade; não utilizar para novos grupos. |

### Organização da aba Defeito

O objeto diagnosis admite somente:
- title: apelido opcional (até 200 caracteres) para a linha de Defeito; title do método continua sendo o nome no cabeçalho da sequência e nas outras abas.
- category: nome opcional da categoria (até 200 caracteres).
- subcategory: nome opcional de uma subcategoria (até 200 caracteres); requer category não vazia.

O campo order fica no método, não dentro de diagnosis. Grupos são criados somente quando há pelo menos um roteiro vinculado. Sua posição é a do primeiro roteiro ordenado que os compõe. A subcategoria funciona da mesma forma. Limite: dois níveis de grupos; sem categoria, a linha aparece diretamente na raiz.

| kind | diagnosis | Apresentação |
|---|---|---|
| symptom | ausente ou {} | Na raiz de Defeito, com title. |
| symptom | {"category":"Erros","subcategory":"SMC"} | Dentro dos grupos declarados; os nomes são exemplos e não são obrigatórios. |
| symptom | {"title":"E006"} | Na raiz de Defeito com apelido E006. |
| start | ausente (sem routes) | START; não aparece em Defeito. |
| start | {"title":"Não liga"} | START e Defeito, compartilhando o mesmo método e os mesmos resultados. |
| circuit | ausente (sem routes) | Circuitos; não aparece em Defeito. |
| circuit | {"category":"Vídeo"} | Circuitos e Defeito, no grupo Vídeo. |
| start/circuit | false | Só nas abas técnicas correspondentes, mesmo se houver routes antigas. |

Um roteiro de tipo symptom não pode usar diagnosis:false. Não existem grupos obrigatórios nem códigos pré-definidos; SMC, POST OUT, UART, Syscon, erro proprietário ou qualquer texto técnico ficam a critério do autor. O clique sobre o roteiro abre imediatamente a sequência. O clique sobre um grupo abre apenas a listagem de seus roteiros. Placas sem roteiros não exibem opções inventadas.

A aba START continua mostrando kind:start; Circuitos mostra apenas kind:circuit, mantendo a pesquisa por CI ou circuito. Ambas respeitam order. Os métodos e a sequência não são duplicados ao aparecerem em mais de uma aba.

### Compatibilidade com arquivos antigos

JSONs sem order e diagnosis continuam válidos. O campo routes clássico continua sendo reconhecido: standby, post-standby, backlight, no-image, charging, dock, blue-screen, orange-screen, touch, storage e other. A interface só mostra os vínculos realmente usados. Uma rota antiga com um único roteiro abre diretamente o método; múltiplos roteiros podem formar um grupo. A rota antiga other deixa de criar o grupo genérico Outros: os títulos dos respectivos roteiros passam à raiz. Métodos symptom sem routes agora aparecem pelo próprio title.

Para migrar exclusivamente a organização de um roteiro antigo:
1. Mantenha o SHA da placa, id do método, todos os ids das etapas e seus targets.
2. Incremente version; adicione order e diagnosis se desejar. O objeto diagnosis tem precedência sobre os vínculos antigos de navegação. Não é preciso apagar routes (podem ter significado de fase nos documentos anteriores).
3. Não altere os campos de steps quando estiver apenas reorganizando. Os resultados da mesma sequência serão recuperados na nova versão, mantendo a versão anterior guardada.

Não crie aliases ou reconstruções de pad por nome suposto. O código usa o ID original; só o programa pode resolver uma referência original única de componente.pino para o ID do pad.

## Etapas de teste e valores esperados

Cada steps[i]:

| Campo | Tipo / limite | Uso |
|---|---|---|
| id | string até 200, única no método | Identidade estável da etapa. |
| instruction | string não vazia até 5.000 | Instrução técnica; obrigatória (pode ser curta). |
| signal | string até 120 | Nome curto da linha. |
| reference | string até 100 | Valor esperado curto; ex.: 3,3 V; não use valores não confirmados. |
| measurementType | texto | Tensão, Modo diodo, Resistência, Frequência, Continuidade ou Observação; quando ausente, a unidade pode identificar o tipo. |
| condition | string até 5.000 | Condição da medida, incluindo fase/estado e alimentação se documentados. |
| phase | string opcional | standby, post-standby ou permanent quando explicitamente documentado (não inferir). |
| expected | string até 5.000 | Detalhe adicional do esperado. |
| target | objeto opcional | {"kind":"pad","id":"ID original"} ou kind=component/net, com ID original inequívoco. |
| status | enum | inferred, documented, repair-observed, validated; obrigatório. |
| evidence | array de textos | Obrigatório; até 30 fontes explícitas, não vazio exceto inferred. |
| onCorrect, onIncorrect | string opcional | ID de etapa posterior ou "end"; não altere os IDs das etapas. |

O comportamento de bancada existente continua: selecionar a etapa localiza o alvo; confirmação correta avança para a próxima etapa definida; incorreta fica na etapa para conferência. Não inventar sinais, tensões, ordem de start, estados ou pinagens; deixar desconhecidos como hipótese/sem referência.

A camada de valores nos pads usa dados numéricos com condição e evidência documentada/validada, no próprio alvo pad exato. Não confundir referência esperada com resultado medido em uma OS.

## Importação incremental, atualização e exclusão

- Novos IDs são acrescentados. Outros arquivos e roteiros permanecem intactos.
- Mesmo ID e mesmo conteúdo: repetição idempotente. Mesmo ID/versão com conteúdo diferente: conflito preservado; confirme a versão nova em vez de sobrescrever sem controle.
- Versão superior do mesmo ID: atualização após confirmação; edições locais marcadas são preservadas na importação automática. Em importação manual, confira a prévia antes de aplicar.
- Na edição pelo programa, desbloqueie a proteção em Gerenciar dados técnicos; o editor permite nome, ordem, categoria, subcategoria, etapas, inclusão, duplicação e exclusão. As setas ↑/↓ reorganizam o catálogo sem trocar os IDs das etapas. A edição é marcada como local.
- Exclusão por JSON: use removed: [{"section":"methods","id":"demo.codigo-a","version":1}] no mesmo envelope. A remoção é explícita e aparece na prévia de confirmação, nunca é inferida pela ausência de um método. Só remove a versão indicada ou uma anterior; versões novas e edições locais protegidas não são apagadas automaticamente. O registro de exclusão impede reimportar a mesma versão removida. Uma versão superior pode ser reintroduzida explicitamente. Outras seções não são removidas por este novo mecanismo.
- Resultados de análise são armazenados separadamente por placa, OS/caso, ID e versão do roteiro. Se apenas título, ordem ou organização mudar e todas as etapas permanecerem idênticas, os resultados são copiados para a nova versão sem apagar os anteriores. Se uma etapa for modificada, a análise da definição anterior permanece no histórico, sem atribuir seus resultados à nova definição. A exclusão de um roteiro não apaga as análises, nem medições ou correções independentes, mas deixa de exibir as referências derivadas exclusivamente desse roteiro.
- O bloqueio de edição continua impedindo alterações manuais. Importar material continua sendo uma operação explícita com prévia e confirmações.

## Exemplo verificável, sem dados reais

Abra Placa_Exemplo_Dinamico.bdv (fixture de teste, sem relação com produto real) e importe Metodos_Diagnostico_Exemplo_Dinamico.json. O SHA-256 corresponde exatamente ao arquivo entregue e todos os targets do exemplo existem. Os valores e códigos ilustram exclusivamente o funcionamento do software, não são dados de Xbox ou Nintendo Switch. Após substituir os dados por documentação real, use o SHA da placa real e referências verificadas do boardview correto.

Antes de importar material real, mantenha cópia dos JSON anteriores e preserve IDs/versões. O código de validação do programa é a autoridade final para identidade, alvo e ramificações.

O arquivo technical-diagnostics.schema.json é o JSON Schema de apoio para validar os campos de diagnóstico em ferramentas externas. A verificação de SHA, IDs repetidos, alvos existentes, desvios entre etapas e demais listas exige o validador do aplicativo.

## Sessões / OS (registros de bancada)

Não pertencem ao JSON técnico de referência. Resultados de todos os métodos da OS usam o mesmo identificador de caso, separado por hash de placa; versões anteriores das definições são preservadas, com deduplicação das migrações de etapas idênticas. Copiar sessão inclui etapas conferidas, medições registradas (inclusive valor informado sem conferência), observações e desfecho, sem incluir referências permanentes ou resultados de outras OS.

Os registros locais de caso existentes preservam id, serviceOrder, title, closed, outcome e campos antigos. resolution é opcional retrocompatível: pending (em análise, closed=false), resolved (resolvido, closed=true), unresolved (não resolvido, closed=true). Registros antigos encerrados sem resolution permanecem não classificados; a solução/observação fica em outcome. A busca na janela Sessão / OS encontra número, título, sintoma, situação e texto do desfecho da placa aberta. O técnico pode reabrir o caso sem apagar testes nem notas.

A busca do histórico agora inclui sinais, componentes/pinos, valores registrados, condições, observações e conclusão, com escopo da placa atual ou todas as placas com casos ou atividades disponíveis no perfil local. No desktop consulta o armazenamento privado local mesmo que o boardview não esteja aberto; na web usa os registros disponíveis no navegador. Não abre, importa ou modifica uma placa durante a consulta. Para retomar uma OS de outra placa, abra seu boardview original. Consultas com sinal e valor/unidade exigem ambos na mesma medição registrada (não no valor esperado e não em outra linha). Referências e observações finais continuam separadas; não há inferência automática de causa.
