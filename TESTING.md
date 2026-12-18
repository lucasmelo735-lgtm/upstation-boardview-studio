# Validação

## Resultado vigente — v0.5.8 publicada
- Build [50352458744](https://github.com/lucasmelo735-lgtm/upstation-boardview-studio/actions/runs/50352458744): 114/114 testes, sem omitidos, auditoria sem alto/crítico.
- Publicação [50353647893](https://github.com/lucasmelo735-lgtm/upstation-boardview-studio/actions/runs/50353647893): digest do artefato original e checksums internos conferidos antes da promoção, sem recompilação.
- Deployment [50353860380](https://github.com/lucasmelo735-lgtm/upstation-boardview-studio/actions/runs/50353860380): build, deploy e report-build-status aprovados; visualização pública confirmou v0.5.8 e estado Pronto.
- EXE portátil (122.888.620 bytes): SHA-256 `a40202ed44dddbfca1c32aeebfc3c3f58de7f7ee55a4ada69963cabbac31e877`.
- ZIP web (2.482.668 bytes): SHA-256 `f7895847a8c39f7cbbbd82365692ca03b9ea3aa9db8071a3e8011ce8bb35cf06`.
- [Release pública](https://github.com/lucasmelo735-lgtm/upstation-boardview-studio/releases/tag/v0.5.8). EXE sem assinatura digital. Testes automatizados win-unpacked e leitura privada de arquivos reais não equivalem a ensaio manual completo do invólucro portátil e uso prolongado em bancada.

Abaixo estão registros históricos dos ciclos anteriores.
Última compilação v0.5.6: https://github.com/lucasmelo735-lgtm/upstation-boardview-studio/actions/runs/50159357731 (50/50 lógica, 15/15 interface, pacote Windows aprovado). CSS posterior f66947e não validado.
## Antes de entregar v0.5.7
- npm ci; npm run prepare:pdf; npm test; npm run test:ui; auditoria de dependências sem atualizações forçadas indiscriminadas.
- Fixtures sintéticas: pesquisa EDM010/EDM-010, agrupamento por identidade, revisões diferentes, duplicatas, ambiguidades, ausência de PDF/boardview, múltiplos documentos, arquivo modificado/indisponível, migração/reconstrução SQLite sem perda.
- Abertura conjunta, restauração após reinício, alternância de abas, painel estreito/largo, lista de pads, sincronização bidirecional sem loops, janela PDF isolada e bloqueio de navegação proibida.
- Regressões: medições, referências, antes/depois, notas, anexos, roteiros, backups, restauração, ZIP/CRC, segurança IPC, modo offline e avulso.
- Medir desempenho com acervo sintético grande; registrar métricas e ambiente, sem inventar resultados.
- Validar visualmente PDF compacto e painel em Windows; testar arquivos reais localmente sem enviar ao GitHub.
- Compilar somente após autorização; testar pacote empacotado, gerar checksums; publicação exige autorização separada.

## Primeiro lote v0.5.7
- Local: 54 testes de lógica passaram (inclui opacidade de 100%, espessura exclusivamente visual, candidatas NETs distintas, grupo de placas confirmado por revisão, pesquisa normalizada e documento associado alterado). Node 24.24.0, PDF.js 4.10.38 existente; lockfile e binário Windows não reconstruídos neste ambiente.
- Chromium local: início do navegador falhou antes dos testes (wrapper aponta para binário ausente). Testes de interface atualizados para fluxo de abas, biblioteca agrupada e fechamento/ocultação PDF. Executar workflow de testes no Windows; revisar resultados antes de release/compilação.

- Validação no GitHub concluída com sucesso: https://github.com/lucasmelo735-lgtm/upstation-boardview-studio/actions/runs/50211561813 (commit 11bf3f86defaa24be66d5ba6f4ab68d8f0fdd03d), etapas npm ci, preparação PDF, sintaxe, npm test e npm run test:ui aprovadas. Sem teste de pacote empacotado ou inspeção visual manual; compilação ignorada.

## Segundo lote v0.5.7
- Local: 57/57 testes aprovados; casos de vínculo entre pastas, duplicação idempotente, hash alterado, biblioteca desativada, remoção sem tocar originais, preservação de JSON técnico e sidecar corrompido, reconstrução do índice, favoritos/recents e estado PDF estritamente vinculado ao hash.
- Suite Playwright: caso desktop adicional de confirmação de vínculo, favoritos/recentes e leitura de PDF retomada após fechar/reabrir e reiniciar. Workflow exclusivo de testes aprovado em https://github.com/lucasmelo735-lgtm/upstation-boardview-studio/actions/runs/50212544258 (commit fb19a99c5c7eca237cdcd1002a69aeaf9ac945e8): instalação, auditorias diagnósticas, sintaxe, lógica e UI Chromium/Electron; sem pacote empacotado.

- Benchmark local Node 24.24.0: 1.000 boardviews pequenos em 500 identidades sintéticas, 549 ms inicial, 179 ms incremental, 1.000/1.000 hashes reutilizados, 21 ms mediana de dez buscas agrupadas, RSS 76 MiB ao final. Não mede PDFs grandes, acervo real ou latência de disco externo.

## Terceiro lote v0.5.7
- 59/59 testes locais aprovados; fixtures novas: somente três campos requeridos; destino estável com metadados opcionais; seleção de documentos dispersos via hash; adição posterior de PDF; revisão divergente impede pareamento automático; manifesto inicial preservado; JSON técnico copiado pelo hash e não duplicado, divergente preservado na origem; pesquisa de família/modelo/observação.
- Testes Playwright desktop atualizados para os campos novos, regressão de vínculo virtual e cenário de organização física com confirmação e abertura conjunta. Execução integrada exclusiva de testes aprovada: https://github.com/lucasmelo735-lgtm/upstation-boardview-studio/actions/runs/50214052056 (commit 9f9f0f63a586f47d4c33fca2ab8d37b8a8cc490c); instalação, auditorias diagnósticas, sintaxe, lógica e Playwright Chromium/Electron. Nenhuma compilação ou publicação.

## Quarto lote v0.5.7
- 63/63 testes locais aprovados (Node 24, 7-Zip oficial 26.06 Linux x64; arquivo upstream SHA-256 2b539cf067b2ad48e1baa5093dbaa8818b73542d1222a0ffde9dc5f2922ea62e). RAR4 e RAR5 sintéticos armazenados, 7Z comprimido realmente criado e lido pelo decoder, entradas ignoradas, CRC, tamanho, caminhos inseguros, duplicatas, senha bloqueada, seleção inválida, sessão encerrada, ZIP deflate e corrupção não selecionada.
- Para repetir teste nativo, definir UPSTATION_TEST_7ZIP para um executável oficial 26.06+; essa configuração existe apenas no teste. Sem ela, teste real do decoder é omitido. Workflow de testes Windows instala versão oficial fixada com SHA-256, sem empacotar Studio. Testes Chromium/Electron de seleção e cancelamento acrescentados, pendentes de execução integrada. Não valida RAR comprimido, acervo real, volumes multipartes ou pacote distribuível.
- Primeira execução integrada do quarto lote: run 50215149280, lógica aprovada e 19/20 testes de interface aprovados (inclusive seleção ZIP e RAR5 desktop). Regressão de layout no desktop: aba de reparos interceptava o botão de registro de medição quando PDF/placa dividiam uma janela pequena. Corrigida a largura do botão Abrir compactado, a altura reservada ao inspector responsivo e a separação de contexto/abas/scroll; acrescentado teste de janela 900×560 com PDF, seleção e registro de medição. Revalidar.
- Revalidação Windows aprovada no run https://github.com/lucasmelo735-lgtm/upstation-boardview-studio/actions/runs/50297921927: 63/63 lógica, 21/21 UI, incluindo regressão de 900×560, ZIP/RAR5 e medições. Workflow de build ignorado.

## Quinto lote v0.5.7
- Local: 64 aprovados de 65 (teste de decoder oficial omitido por binário local ausente; o CI instala e valida o decoder). Inventário abortado com checkpoint, invalidação de cache por alteração/force, cancelamento durante segunda página/documento PDF, preservação de resultado anterior e remoções só após varredura completa, reabertura SQLite e reaproveitamento de hashes.
- UI: novo teste Electron de cancelar uma varredura pausada, mesmo com o menu de gestão fechado, e retomar; execução integrada pendente.
- Benchmark local Node v24.24.0, 1.200 boardviews pequenos sintéticos: cancelamento na 304ª entrada em 101 ms; reabertura, retomada/indexação em 431 ms (303 reaproveitados, 897 calculados); incremental em 84 ms, 1.200 reaproveitados, RSS final 76 MiB. Medidas apenas deste ensaio, não garantias.
- GitHub Windows: https://github.com/lucasmelo735-lgtm/upstation-boardview-studio/actions/runs/50298371353 — 65/65 lógica (incluindo decoder oficial), 22/22 UI, todos aprovados; auditoria 12 moderados de ferramentas dev, 0 alertas de runtime, nenhum alto/crítico. Sem build ou publicação. Ainda obrigatório ensaio visual/manual com arquivos reais antes de distribuição.

### Sexto lote — revisão e recuperação
- `npm test`: 67/68 aprovados localmente (1 omitido sem 7-Zip oficial no ambiente); novos testes de fila por código, conflito de identidade legada, originais preservados, layout/pointer por hash e validação de preferências no backup.
- Playwright: filtros de medições, fluxo de seleção explícita de candidatos e organização em uma pasta, fechar/reabrir o equipamento preservando PDF oculto, página e aba Diagnóstico. CI Windows pendente; o ambiente local não dispõe dos executáveis de navegador/Electron.
- Auditoria: override semver 7.8.6 seletivo; não aplicar `npm audit fix --force` (rebaixaria a cadeia de empacotamento). Revalidar relatório oficial no workflow de testes; compilação bloqueada até autorização.
- Primeira execução Windows do sexto lote (50300056406): 68/68 lógica, 21/22 UI. O teste da revisão guiada selecionava o diálogo de candidatos ainda aberto enquanto a inspeção IPC preparava o formulário de identificação. Corrigido o seletor para esperar o formulário Identificar placa e seus três campos obrigatórios. Auditoria: 11 moderados de build, zero de execução, zero altos/críticos. Revalidação necessária.
- Revalidação do sexto lote: https://github.com/lucasmelo735-lgtm/upstation-boardview-studio/actions/runs/50300449843 — commit adf347a0b1942489b48d16b9a408492db17868f7, 68/68 lógica, 22/22 UI, 0 omitidos. Compilação ignorada. Auditoria de dependências sem alertas de execução; 11 moderados de desenvolvimento, nenhum alto/crítico.

## v0.5.7 — sétimo lote (18/12/2026)
- Lógica local: 69 aprovados/70, 1 omitido (7-Zip oficial ausente); novos testes de procedência exata (inclusive suplemento de duplicata, reinício, perda de destino, preservação de bytes) e busca normalizada (ranking, ambiguidade, paginação).
- Chromium local independente do pacote: 18/18 testes web, 5 Electron omitidos para CI Windows. Novo teste de duas placas e dois PDFs: medições independentes, vínculo, troca durante pesquisa, página, recarga e fechar apenas PDF. Teste tela 900×560 exige corpo do leitor >110 px e medição acessível.
- Real, privado, sem anexos no GitHub: EDM-010 XZZ PCB, manual 47 páginas, PDF fotográfico 1 página. Abertura local (tempos pontuais até status/canvas: placa 569 ms, esquema 169 ms, foto 140 ms); busca R5101, pesquisa textual EDM-010, troca em pesquisa, recarga e página 2 confirmadas. Primeira execução detectou exceção do PDF.js na troca; preparação dos ativos aplica pequena correção para cancelar tarefas nativas de busca obsoletas, reteste sem erros JS. SHA-256 dos três originais conferido antes/depois. Catálogo SQLite temporário: indexação 1.493 ms, 3 documentos, 0 erros; revarredura 1 ms, 3 reutilizados/0 rehash. Consulta de conteúdo R5101: placa e páginas 21/33/46. Heap JS principal pós-GC: 26/29/30/28 MiB conforme PROJECT_STATUS; números de uma sessão local, sem inferir memória total, melhoria percentual ou desempenho em outras máquinas. Foto não tem OCR/overlay automático.
- Revalidação oficial do sétimo lote: workflow exclusivo de testes Windows pendente. Não equivale à validação de instalador final; sem publicação.
- Ensaio adicional com cópias temporárias reais: consolidar apenas boardview e esquema EDM-010, reindexar, pesquisar EDM010; 1 grupo, 2 documentos verificados e apenas fotografia não selecionada na fila. Abertura dos dois via backend com hash confirmado. Originais e cópias legadas intactos.
- Validação oficial: https://github.com/lucasmelo735-lgtm/upstation-boardview-studio/actions/runs/50307189999 — commit 9e9d9f80afa2b7974d8e921be84d3151a12e0f02, 70/70 lógica, 23/23 UI Chromium/Electron Windows, zero omitidos. Runtime sem alertas; 11 moderados de desenvolvimento, 0 altos/críticos. Workflow de compilação 50307189898 ignorado.

## v0.5.7 — identidade e empacotamento
- Conferência visual do monograma em fundos claros e escuros nas dimensões usuais de ícones; teste de PNG RGBA 256×256, ICO com nove resoluções 16–256 px, integridade dos frames e versão do manifesto/lockfile. Playwright verifica cabeçalho, favicon, tela inicial e versão Electron.
- Workflow [build-v057] repete auditoria (bloqueia alto/crítico), 7-Zip oficial fixado por SHA-256, lógica, Chromium/Electron, compilação portátil Windows x64, metadados do executável e teste do desktop empacotado. Artefato web e checksums ficam no Actions; nenhuma publicação automática.
- Run oficial aprovado: https://github.com/lucasmelo735-lgtm/upstation-boardview-studio/actions/runs/50308881869 — commit 66a17763a4b4d6a592351a3ec265fb16cdaa6f29, 71/71 lógica, 23/23 interface e 5/5 desktop empacotado (win-unpacked), zero omitidos. Metadados Windows 0.5.7 confirmados; EXE portátil, ZIP web e checksums gerados. Auditoria sem alto/crítico (11 moderados de ferramentas dev). Artefato 17230529684 com retenção de 30 dias. A validação automatizada utiliza o executável interno empacotado, não substitui ensaio manual do invólucro portátil na bancada; nenhuma publicação.

## v0.5.7 — verificação de publicação (18/12/2026)
- [Run de publicação 50311471355](https://github.com/lucasmelo735-lgtm/upstation-boardview-studio/actions/runs/50311471355) aprovado: download do build já validado, SHA-256 externo e dos dois pacotes conferidos, release pública e branch estática criadas. Não houve reempacotamento.
- EXE portátil: 122.867.669 bytes; SHA-256 `802e4385bbdbc8c74e345208b052ea45e1f23af3be8d74878fa3b3ed239015e3`.
- ZIP web: 2.472.226 bytes; SHA-256 `35ddc6af7bbda43ad7a4b538a77c41834913a86eacf79a95464f3fc79bac4351`.
- [Pages 50311727926](https://github.com/lucasmelo735-lgtm/upstation-boardview-studio/actions/runs/50311727926) aprovado; navegador na URL pública exibiu v0.5.7, Pronto, identidade visual e seis abas. Esta conferência é inicial, não uma repetição da suíte com material privado no site público. Ensaio manual Windows portátil e utilização prolongada continuam pendentes.

## v0.5.8 — primeiro lote
- Local: Node 24.24.0, npm run prepare:pdf, node --check (app.js, pdf-reader.js, visualization.js e teste de UI), npm test: 71 aprovados/72; 1 teste do 7-Zip oficial omitido (binário não disponível). Teste unitário novo verifica GND/variantes em todos os modos, exclusão de nomes de sinais por prefixo, permanência das redes distintas.
- Revisão de integração: fixture sintética multipágina e placa com R1/VCC/GND. Novo teste Playwright verifica clique normal preservando página e consulta, Ctrl+clique localizando texto R1, contador, centralização nos eixos até limites possíveis, zoom inalterado, próxima ocorrência e supressão GND. Teste de busca existente atualizado para verificar realce nativo e ação Localizar no boardview. Testes UI não executados localmente pois binário Chromium/Electron indisponível. Validar no workflow Windows exclusivamente de testes, não compilar. Teste real privado, modo limpo, rotação, histórico e migração física ficam para lotes seguintes.

### Primeiro lote — verificação integrada
[Run 50339553878](https://github.com/lucasmelo735-lgtm/upstation-boardview-studio/actions/runs/50339553878): job tests no Windows concluído com sucesso, incluindo npm test, Chromium/Electron UI e instalação de decoder oficial. Sem build/publicação.

## v0.5.8 — segundo lote
- Local: npm run prepare:pdf; sintaxe pdf-reader.js e workspace.spec.mjs; npm test 71 passados/72 (1 omitido por ausência do 7-Zip oficial). Código não empacotado. Chromium local indisponível.
- Regressões: testes UI existentes usam menu compacto para associação, notas, ocultar painel e janela independente. Pesquisa aberta explicitamente antes de editar. Novos cenários: 900×560, duas linhas permanentes, área útil ganha no modo limpo, Ctrl+clique e Ctrl+F mantendo modo limpo, lista nativa de páginas, restauração da preferência após reload, retorno exato a página/zoom/scroll após busca e outra ampliação, leitor independente que mantém preferência separada do integrado. CI Windows ainda necessário. Não afirmar validação visual manual ou dos documentos reais.

## v0.5.8 — terceiro lote
- Segundo lote aprovado em [50343997300](https://github.com/lucasmelo735-lgtm/upstation-boardview-studio/actions/runs/50343997300), lógica e UI Windows.
- Node 24.24.0, prepare:pdf, npm test: 74 aprovados/75 (decoder 7-Zip oficial omitido localmente). Cobertura sintética: quatro campos válidos e canonicalização EDM, diretórios distintos não agrupados, vínculo histórico preservado sem abertura/associação virtual, migração layout 2/3 com procedência e revisão, abertura por hash após consolidação, registros idênticos e preferências migradas somente por pasta inequívoca/hash, excluir documento/pasta e restaurar, bloquear abertura conjunta de documento excluído; revalidar e recriar SQLite sem ressuscitar exclusão, arquivo alterado volta à revisão. Arquivos originais e JSON verificados.
- UI Electron revisada para fluxo físico e favoritos/recentes, presets dependentes, quatro campos obrigatórios, exclusão/restauração. CI Windows pendente no terceiro lote; ainda não foi feita validação manual com grandes acervos nem ensaio de bancada. Testes somente, sem build/publicação.

## v0.5.8 — quarto lote
- Terceiro lote: [50345769391](https://github.com/lucasmelo735-lgtm/upstation-boardview-studio/actions/runs/50345769391) passou lógica 75/75, UI 22/26; quatro falhas Electron ao procurar Biblioteca. Causa identificada: novo plate-identity.js bloqueado pelo protocolo interno. Correção testada com grafo de dependências locais e bloqueio de caminhos internos/traversal.
- Local: Node 24.24.0; npm test 77/78 aprovados, zero falhas, um decoder oficial 7-Zip omitido. Fixture sintética de 35 placas cobre contagem distinta, aliases, paginação e filtros antes da paginação, abrir pasta com hash exato, exclusão/restauração, duplicatas ambíguas, recuperação somente JSON após PDF removido e recusa de hash incompatível. UI cobre biblioteca no web, navegação Videogame/Sony/PlayStation 5, breadcrumbs e ação abrir pasta; execução Windows pendente. Nenhum benchmark de memória nem testes reais alegados; sem build/publicação.

## v0.5.8 — quinto lote
- npm test 78/79 (um decoder 7-Zip omitido localmente), sintaxe app.js e workspace.spec.mjs. Teste da janela virtual para 10.000 pontos (começo/meio/fim e vazio), teste de árvore excluindo identidade layout 2 coincidente. Fixture UI de 500 pads valida quantidade limitada de elementos montados, acesso ao último ponto, filtro das NETs e seleção preservada ao alternar abas. CI quarto lote 50348798825: lógica aprovada, teste de UI ainda executando. CI do quinto lote necessário. Não confundir teste de quantidade de elementos com medição de FPS/uso de memória ou inspeção manual.

- Run 50348798825 concluído: 78/78 lógica e 25/26 UI. Falha remanescente no tratamento de confirm() pelo Playwright Electron, com erro No dialog is showing. Novo teste exige diálogo interno visível, Cancelar em foco, cancelamento mantendo placa, confirmação e restauração. Revalidar; nenhum build.

## v0.5.8 — sexto lote
- [50349453904](https://github.com/lucasmelo735-lgtm/upstation-boardview-studio/actions/runs/50349453904) aprovado: 79/79 lógica, 27/27 UI Windows, sem omitidos, build/publicação skipped.
- Local Node 24.24.0: prepare:pdf, sintaxe, npm test 81/82 (decoder oficial ausente). Fixtures sintéticas de migração de layout 2, espelhos válidos/errados, recuperação após nova edição e reindexação, origem divergente e destino ausente, preferência parcial/ambígua/destino já preenchido, correção layout 3 completa e proteção contra troca de fabricante/código ou pasta ocupada; originais e revisões preservados, exclusão reversível. UI ampliada para modelos, cadastro de nova família e migração de favorito em Electron; aguardar CI.
- Ensaio privado de leitura (sem copiar/alterar/publicar material real): placa PS5 XZZPCB de ~4,6 MiB, 5.950 componentes, 15.417 pads, 1.803 NETs, 81.191 segmentos, 7.318 vias, 8 camadas; parse ~412 ms, construção do índice básico ~4 ms, aumento de heap retido pós-GC ~22 MiB (uma medição Node local, não consumo total). Maior GND reconhecido 5.029 pads; faixa virtual inicial 15 linhas para 360 px. PDF de esquema ~2,15 MiB/47 páginas, abertura ~3 ms e extração de texto ~1.187 ms; PDF fotográfico ~11,9 MiB/1 página, abertura ~68 ms, sem texto nativo (não OCR). Medidas aproximadas deste ambiente, não garantem FPS/latência Windows; não medem renderização de PDF/canvas nem ensaio completo de bancada. Não incluir arquivos, caminhos locais, dados elétricos ou imagens privadas na versão pública.

- **Resultado Windows do sexto lote:** [50351687202](https://github.com/lucasmelo735-lgtm/upstation-boardview-studio/actions/runs/50351687202) aprovado, 82/82 lógica, 27/27 UI (55,6 s), zero omitidos, decoder oficial incluído. Confirma modelos, reorganização completa e favorita, preservação de origem e abertura da nova pasta; suíte sintética. Auditoria npm: zero alto/crítico, 11 moderados dev, zero em execução. Build/publish omitidos. Não substitui validação visual de arquivos reais.

## v0.5.8 — compilação autorizada
Marcador [build-v058]: repetir auditoria, 7-Zip oficial, 82 testes de lógica, 27 testes de interface Chromium/Electron, empacotar e verificar metadados v0.5.8 e executar testes de desktop empacotado; ZIP web e checksums somente como artefatos até aprovação.

- [Build Windows 50352458744](https://github.com/lucasmelo735-lgtm/upstation-boardview-studio/actions/runs/50352458744) aprovado: 82/82 lógica, 27/27 UI e 5/5 desktop empacotado, 114 testes sem falhas/omitidos, auditoria sem alto/crítico. Artefato 17251419702, SHA-256 externo b78f52aeba41b55c7ed0d3f03a50a22e7f98aee79a2ccfe547b9b5780833a2d9. EXE portátil sem assinatura; testes do executável interno win-unpacked não substituem ensaio do invólucro e uso prolongado na bancada.

## v0.5.9 — primeiro lote
- Node 24.24.0, preparação PDF e testes de lógica: 87 no total, 86 passaram, 1 omitido (7-Zip oficial indisponível), zero falhas. Novos testes cobrem sugestões de modelo inadequadas, conflitos de código/marca/revisão, par inequívoco, ausência de texto, versões múltiplas, código no diretório, seleção obsoleta, preflight de destino incompatível, plano sem escrita, cópia com evidência/SHA, preservação de originais, inventário ZIP separado, entrada insegura e arquivo alterado/indisponível, CLI read-only em pasta disjunta, JSON de relatório válido.
- UI Chromium/Electron: ampliado cenário de clique normal/Ctrl+clique e controles de sincronização, incluindo antiga preferência ativa e nova preferência desligada; nova UI desktop para inventário e organização em massa com seleção desmarcada e confirmação. Chromium local indisponível (wrapper sem binário). Aguardar CI Windows e avaliação real de escala e bancada. Não confundir leitura/listagem de compactados com importação em massa de entradas.
- Nenhum build ou publicação executados neste ciclo.

Reforço: teste de PDF com nome genérico e código único no texto, boardview byte a byte idêntico com outro código bloqueia ambos para aprovação em massa, conflito PlayStation 4/EDM e retorno após retirar a cópia conflitante. 86/87 testes locais, zero falhas.
