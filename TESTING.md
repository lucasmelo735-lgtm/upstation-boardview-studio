# Validação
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
