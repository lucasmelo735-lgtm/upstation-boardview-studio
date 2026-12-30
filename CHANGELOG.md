# Histórico resumido

## v0.5.15
- Métodos de diagnóstico com busca, editor, importação multi-registro, título do JSON, navegação por pad/NET/componente e resultados por caso.
- Correções por SHA, valores/códigos/funções/datasheet como informações, busca original/corrigida e opção de visualização original.
- Conhecimento de reparos, perfis de consumo manuais e consulta de métodos entre placas pelo identificador exato.
- Backup, importação com prévia, versão e conflito; leitura de JSON adjacente; nenhuma alteração de topologia ou dados reais.


## v0.5.14 — candidata
- Biblioteca gráfica/compacta, navegação dinâmica, logos e fotos locais com créditos, aliases sem mesclar códigos ou revisões, busca global ou na pasta, situação dos documentos e dados técnicos verificáveis.
- Referências mais cedo conforme a geometria na tela, seleção de componente pelo contorno, pads preservados, realce térmico visual, indicação de orientação refinada; halo de localização adaptativo e opcional, sem animação persistente.
- Inspector fixo/flutuante/recolhido; atalhos, arraste, tamanho, transparência e restauração de posição persistentes.
- Mantém procedimentos copy-only e SHA-256, revisão de duplicatas e origens, dados técnicos existentes. Metadados de versão 0.5.14; testes e empacotamento automatizados, publicação não autorizada nesta etapa.


## v0.5.11 — desenvolvimento (21/12/2026; não publicada)
- Alternância TOP/BOTTOM com espelhamento automático quando as faces usam coordenadas alinhadas, ajuste manual por SHA e Espaço no canvas. A geometria nativa permanece intacta.
- Contornos estimados discretos, corpo de três terminais quando houver oposição inequívoca e prioridade do clique nos pads reais.
- PDF: zoom Ctrl+scroll normalizado e mais suave, seleção de texto por padrão, menu contextual e texto selecionado em Ctrl+F; Espaço continua movimentando o PDF.
- Arraste conjunto encaminha os documentos abertos à mesma identificação de biblioteca; confirmações e cópias verificadas continuam explícitas.
- Fichas de candidatos aceitam arquivos na raiz ou em Candidatos/, com SHA/tamanho, agrupamento conservador de títulos sem código, pesquisa por palavras e filtros recolhíveis de categoria/marca/modelo/revisão. Nenhuma confirmação elétrica automática. Registros existentes lidos apenas pelo SHA do BV escolhido e validados pelo importador.
- Calculadora local SMD (3/4 dígitos, R/L e EIA-96), divisor ideal e feedback convencional, preenchimento manual.


## v0.5.10 — desenvolvimento (não publicada)
- Biblioteca: fichas candidatas na pesquisa de placas, códigos normalizados, títulos originais, filtro BV legível/esquema/ambos, alternativas e visualizações estáticas, gestão recolhida, associação explícita por hashes e revogações.
- Referências de esquema independentes, por hash exato, com seleção de ficha JSON local; conhecimento oficial confirmado segue separado.
- Renderização desacoplada de resize e salvamento, indicador estável; modos técnico, completo e sessão manual. Ctrl+S; cache de documentos e ações explícitas preservadas.
- Abertura de documentos pelo argumento de linha de comando do Explorer, inclusive segunda instância; pasta de dados, backup técnico e preferências da associação.
- Extensões candidatas GR/F2B inventariadas por sniffing, sem garantia de decodificação de variantes desconhecidas.
- Testes novos de integração, segurança, evidência, modos de salvamento e abertura Shell; aguardando validação integrada e bancada. Nenhuma compilação ou publicação.

## v0.5.9 — primeiro lote (em desenvolvimento)
- Controle explícito Auto: sim/não e checkbox de sincronização persistente; padrão desligado, sem alterar a localização explícita por Ctrl+clique.
- Sugestões de modelos filtradas por marca; erros de identidade mostram origem/destino. Corrigir identificação de pasta completa por cópia, revisões protegidas; originais preservados.
- Organização em massa com prévia, evidência, revisão de conflitos, até 10 propostas selecionadas, revalidação de hashes, progresso/parada entre grupos. Aprovação em massa inicial restrita a EDM e HAC/HEG/HDH; sem confirmação automática.
- Inventário e listagem segura de compactados, sem importação de entradas em massa. Utilitário genérico local de revisão. 86/87 lógica local, um decoder oficial omitido; CI Windows inicial 115/115, sem omitidos. Reforços de identificação e proteção contra SHA compartilhado em novo commit; CI de regressão em acompanhamento (ver TESTING.md). Sem nova compilação ou publicação.

## v0.5.8 — publicada (18/12/2026)
- Localização placa → PDF com Ctrl+clique/menu, centralização e realce temporário de ocorrência; sincronização opcional, sem saltos por clique normal. Leitor compacto, modo limpo e retorno ao contexto anterior.
- GND destaca pontos sem linhas lógicas; inspector de Pads/NETs virtualizado e navegação por teclado.
- Biblioteca física por categoria/fabricante/família-modelo/código, presets, pesquisa por aliases, vínculo na mesma pasta confirmada, remoção reversível, organização e migração protegida de registros/preferências. Nenhum original ou schema técnico alterado.
- [Build](https://github.com/lucasmelo735-lgtm/upstation-boardview-studio/actions/runs/50352458744): 82/82 lógica, 27/27 interface, 5/5 desktop empacotado; 114/114, sem omitidos. Publicação [50353647893](https://github.com/lucasmelo735-lgtm/upstation-boardview-studio/actions/runs/50353647893) a partir do artefato validado; [Pages](https://github.com/lucasmelo735-lgtm/upstation-boardview-studio/actions/runs/50353860380) implantado com sucesso, v0.5.8 confirmada no navegador.
- [Release](https://github.com/lucasmelo735-lgtm/upstation-boardview-studio/releases/tag/v0.5.8) Windows portátil x64 sem assinatura e ZIP web, checksums anexados. v0.5.7 e main preservados. Ensaio manual prolongado na bancada permanece pendente.

## v0.5.8 — sexto lote (desenvolvimento)
- Quinto lote e diálogo corrigido aprovados no Windows: 79/79 lógica e 27/27 UI.
- Edição de modelos na placa e organização de pasta completa por cópia, com proteção de código/fabricante/revisões.
- Migração de espelhos por hash/recibo imutável; preferências exatas, conflitos preservados.
- 81/82 lógica local (decoder omitido); leitura real PS5 e dois PDFs concluída. Windows 50351687202 aprovado: 82/82 lógica e 27/27 interface, zero omitidos. Sem build/publicação.

## v0.5.8 — quinto lote (desenvolvimento)
- Inspector de pads/NETs compacto e virtualizado, filtros/posição por contexto e navegação por teclado.
- Navegação hierárquica somente para layout 3 disponível, mantendo pesquisa global de legados.
- 78/79 local (decoder oficial omitido); validação Windows pendente. Sem build/publicação.

## v0.5.8 — quarto lote (desenvolvimento)
- Corrigido módulo plate-identity.js bloqueado no Electron; lista de assets restritiva e teste do grafo de dependências.
- Navegação por pastas confirmadas, contagem de placas, filtros indexados, paginação e ação Abrir pasta.
- Recuperação técnica só com JSON/hash, sem recarregar PDFs e placas; buffers de documentos transferidos no worker.
- Terceiro lote: 75/75 lógica e 22/26 UI Windows. Quarto lote: 77/78 lógica local (decoder omitido), revalidação Windows pendente. Sem compilação/publicação.

## v0.5.8 — terceiro lote (desenvolvimento)
- Segundo lote aprovado no CI Windows 50343997300.
- Biblioteca layout 3: categoria/fabricante/família-modelo/código obrigatórios, presets editáveis, agrupamento por diretório confirmado e aliases de consulta.
- Migração assistida copy-only; vínculos virtuais antigos preservados como sugestões, sem associação ativa. Revisões, procedência e JSON preservados.
- Remoção reversível do catálogo por documento ou pasta, persistente independentemente do SQLite; sem apagar arquivos.
- 74 testes locais aprovados/75 (decoder oficial omitido); UI Windows pendente. Sem compilação/publicação.

## v0.5.8 — segundo lote (desenvolvimento)
- Primeiro lote aprovado no [CI Windows](https://github.com/lucasmelo735-lgtm/upstation-boardview-studio/actions/runs/50339553878).
- Leitor PDF com duas linhas permanentes, menu único, pesquisa recolhível e modo limpo persistente em cada tipo de janela; lista opcional de páginas e contador nativo, pulso temporário do realce.
- Retorno ao ponto pré-busca com escala/rotação/scroll, por aba durante a sessão.
- Testes locais de lógica aprovados (um decoder omitido); CI da nova UI pendente. Sem compilação/publicação.

## v0.5.8 — primeiro lote (desenvolvimento, sem release)
- Navegação explícita placa→PDF com Ctrl+clique/menu, sincronização opt-in sem seleção automática no sentido inverso e sem GND. Usar ocorrência de texto nativa com centralização nos limites da área visível, destaque temporário e preservação de zoom. Eliminar segunda busca e opção redundante do menu.
- GND sem gerar linhas lógicas em nenhum modo; preservar NETs e geometria.
- 71 testes locais aprovados, 1 omitido; UI integrada pendente. Biblioteca layout 3 e acabamento visual ainda planejados.

## v0.5.7 — publicada em 18/12/2026
- Nova identidade minimalista UP, inspector com seis abas, cobre por camada, fechamento e sincronização opcional do PDF, navegação por NETs distintas sem inferência elétrica.
- Biblioteca por identidade de placa, organização fabricante/família/código em cópia, revisão guiada, pesquisa indexada, retomada de indexação, sessões e medições refinadas; originais e registros JSON preservados.
- ZIP web/desktop e RAR4/RAR5/7Z desktop via 7-Zip oficial instalado; recuperação e memória aprimoradas. Ver detalhes e limitações nos lotes abaixo.
- [Release](https://github.com/lucasmelo735-lgtm/upstation-boardview-studio/releases/tag/v0.5.7) e [web](https://lucasmelo735-lgtm.github.io/upstation-boardview-studio/) publicadas a partir dos pacotes já validados; 99 testes aprovados no build. Branch main anterior preservada. Sem overlay fotográfico, RAR/7Z web ou teste de 10 TB nesta versão.

## v0.5.7 — sexto lote (18/12/2026, desenvolvimento)
- Fila de revisão pesquisável com candidatos por código, prévia, seleção manual e proteção de identidades legadas.
- Layout e fechamento do equipamento por hashes; restauração de aba, etapa de diagnóstico e estado do PDF, backup de preferências.
- Medições filtradas e paginadas; comparação indexada de registros compatíveis.
- Correção seletiva de semver 7 na cadeia de build; validação integrada pendente, sem empacotamento ou publicação.
## v0.5.7 — desenvolvimento, primeiro lote
- Painel de seleção fixo e seis abas, pesquisa por teclado, ferramentas de placa e PDF recolhidas.
- Opacidade do cobre corrigida, cor e isolamento por camada, espessura visual; fechamento explícito de PDF e retorno à placa.
- Consulta agrupada por identidade confirmada e revisão, escolha de alternativas e normalização de pesquisa; leitura verificada independente de boardview/esquema.
- Sincronização opcional com PDF vinculado e navegação por candidatos de dois pads/NETs distintas, sem inferência elétrica.
- 54 testes de lógica locais aprovados; workflow Windows de testes de lógica/interface aprovado (run 50211561813); inspeção visual manual e pacote empacotado ainda pendentes. RAR/7Z, associação virtual durável e recuperação integral de equipamento seguem pendentes. Nenhuma nova compilação/publicação.
## Pós-v0.5.6
f66947e: CSS compacto do PDF; pendente validação visual e compilação.
## v0.5.6
Casos de reparo/OS, medições antes/depois, laudo, ZIP com CRC, arrastar documentos, favoritos, régua/lupa, isolamento, atalhos, backups locais versionados e restauração, recuperação de janelas, segurança PDF e dependências. Validação Windows: run 50159357731.
## v0.5.5
Leitor PDF offline, biblioteca opcional, identidade confirmada, abas, comparação, registros técnicos, cores, navegação e recuperação. Run 50050513616.
Histórico detalhado: README.md e commits Git. Este resumo não substitui o histórico original.

## v0.5.7 — desenvolvimento, segundo lote
- Associação virtual confirmada de arquivos em pastas distintas, preservando originais; persistência independente do índice e verificação de SHA-256.
- Busca por placas favoritas/recentes, restauração de leitura PDF por identidade e hash, cache limitado dos manifestos durante indexação.
- 57 testes locais e suíte integrada Chromium/Electron aprovados no run 50212544258. Vínculos/preferências ainda não fazem parte do backup técnico portátil. Nenhuma compilação/publicação.

## v0.5.7 — desenvolvimento, terceiro lote
- Identificação: fabricante, família e código de placa como únicos obrigatórios, prévia da pasta, demais dados opcionais pesquisáveis.
- Organização física copy-only `Fabricante/Família/Código`; ação Organizar selecionados, cópia de JSONs técnicos verificados, principais documentos juntos e revisões/variantes por documento.
- Manifestos e vínculos legados preservados; não migrar nem excluir automaticamente. 59 testes locais e suíte integrada Chromium/Electron aprovados (run 50214052056). Sem compilação/publicação.

### v0.5.7 — quarto lote (desenvolvimento)
- Abertura de compactados com seleção antes da extração, filtro de documentos técnicos, progresso, cancelamento, verificação CRC e ZIP em worker.
- RAR4/RAR5/7Z no desktop com 7-Zip oficial 26.06+ instalado pelo usuário; sem extrair arquivos na biblioteca. Sem senha, sem indexar entradas internas e sem RAR/7Z web por enquanto. 63 testes locais aprovados; validação integrada pendente. Sem build ou publicação.

### v0.5.7 — correção de compactados e quinto lote
- Corrigido painel pequeno com PDF/boardview: botão de compactado não força outra linha, inspector possui área de rolagem utilizável e abas em fila única no dock. Run 50297921927: 63/63 lógica, 21/21 interface aprovados.
- Cancelamento e pausa de indexação, checkpoint persistente dos SHA-256, retomada de documentos concluídos, proteção contra reconciliação parcial e troca de pasta durante operações. 64 testes locais aprovados, um teste de decoder não executado no ambiente local; CI pendente.
- Quinto lote validado: 65 testes de lógica e 22 de interface passaram no Windows (run 50298371353). Sem build/publicação.

### v0.5.7 — estabilização final (em desenvolvimento)
- Consolidar origens já confirmadas por procedência e SHA-256, sem ocultar duplicatas não selecionadas nem apagar arquivos.
- Índices SQLite e busca exata/prefixo/substring de placa paginada; validações de hash em streaming.
- PDF ativo sob demanda, liberação dos demais transportes, cache de sessões limitado/prioritário e correção de corrida do PDF.js durante troca de abas; isolamento de contextos e documentos compartilhados.
- Menos espaço vertical para controles em tela baixa; navegação/fechamento preservados; testes de múltiplas sessões e validação real EDM-010.
- Nenhum empacotamento ou publicação neste lote.

### v0.5.7 — candidata à distribuição (18/12/2026)
- Nova marca original aprovada: monograma UP vermelho minimalista, com PNG e ICO multirresolução, sem tipografia minúscula no ícone.
- Versão 0.5.7 alinhada em pacote, lockfile, cabeçalho e nomes de artefatos. Compilação autorizada, publicação ainda separada.
- Compilação Windows x64 portátil e ZIP web concluídos com sucesso (run 50308881869); 71/71 lógica, 23/23 UI e 5/5 desktop empacotado. Artefatos e checksums disponíveis no Actions, não publicados.


### v0.5.8 — correção da confirmação do catálogo
- Quarto lote: Windows 78/78 lógica, 25/26 UI; única falha na automação do diálogo nativo. Confirmação interna acessível, cancelamento padrão e teste de ambos os caminhos. Sem build/publicação.

### v0.5.9 — reforço da primeira etapa
- Pista de código extraída de PDF com nome genérico e bloqueio de hashes idênticos sob códigos diferentes no catálogo; nenhuma confirmação automática.

### v0.5.9 — consolidação de compactados
- Ação Organizar documentos verificados reutiliza formulário de identificação e confirmação de destino. Seleção por placa, cópia somente das entradas escolhidas, hash/CRC, revalidação, índices atualizados e deduplicação.
- Procedência de entrada e contêiner por documento em manifesto e suplementos, preservada na reorganização; temporários fora da biblioteca. Sem empacotamento ou publicação.

### v0.5.9 — candidato de fechamento funcional
- Fila persistente independente do catálogo, planos verificáveis, retomada por placa, cancelamento seguro e reuso de destinos idênticos; aprovar até 50 grupos por rodada, acumular lotes.
- Adesão de pasta canônica existente sem duplicação; análise e organização assistida de várias placas/compactados, procedência por entrada, cache local, conflitos conservadores.
- CLI local com relatório de prévia e aprovação por SHA-256, execução e retomada, sem envio externo. Fonte protegida, destino separado ou adesão in-place autorizada.
- Pistas adicionais PS2, Wii/Wii U, DS/3DS com evidência nativa de modelo. Compactados desktop até 4 GiB em estágio privado via streaming/7-Zip, limites de saída preservados, recuperação conservadora de estágio.
- Validações documentadas em TESTING.md. Nenhum empacotamento/publicação neste lote; v0.5.8 pública preservada.

## v0.5.12 — candidato
- Aparência de bancada: grafite, intensidade do corpo ajustável de 0 a 100%, cores neutras do cobre, alternância cores por camada e transparência rápida; tamanho do texto ajustável, tentativa de evitar sobreposição de textos/pads, marcador triangular para pino 1/A1 explícito, pad GND grande atenuado sem modificar geometria. Preferências customizadas preservadas; padrão anterior acessível por preset. Minimapa opcional em visão única (não em integral dual).
- Diagnóstico por roteiro separado, estados correto/incorreto/pendente e legado concluído sem classificação, observações opcionais, filtro, localização, reordenação, reinício, remoção com confirmação e desfazer/refazer. Importação oferece substituir, separar ou cancelar; exportação JSON de sessão existente inclui grupos e estados. Não modifica os documentos nem as referências de bancada.
- Windows: alvo NSIS assistido por máquina além do portátil, associação de extensões reconhecidas; aplicação não assinada; teste de instalação silenciosa e execução no CI. Sem publicação automática.
- Não inclui IA, extração de PDF, classificação adicional de vias/pontos de teste sem dados explícitos nem redesign amplo da barra; ajustes responsivos existentes preservados.

## 0.5.16 — desenvolvimento
- Diagnóstico por sintomas, START e circuitos; sinal/referência em lista clicável, indicação de resultado por análise e localização automática.
- Referências no desenho somente em pads com evidência e condição explícitas; detalhes recolhidos.
- Menu discreto de administração com edição protegida por padrão, importação unificada, backups e ferramentas antigas preservadas.
- Biblioteca mais compacta, manutenção e filtros avançados recolhidos, remoção de atalho redundante de pendências e abertura por duplo clique.

## v0.5.17 — bancada e biblioteca (em desenvolvimento)
- Camada independente de medidas: ativar/desativar, tensão, modo diodo, resistência, frequência; condição e origem no menu. Referências documentadas/validadas de pads exatos de métodos e registros locais/legados por SHA. Sem projeção por NET; divergências exigem condição. Valores proporcionais, rotacionados com pad, ocultados quando o zoom não permite leitura; fonte no cursor.
- Barra superior agrupada por documentos, visualização e bancada. Ferramentas secundárias reunidas em Mais, atalhos e ações anteriores preservados.
- Biblioteca com navegação lateral por categorias/pastas, cartões compactos de equipamentos, abas Pastas/Favoritos/Recentes/Arquivos, filtros e gerenciamento em painel recolhido. Nenhum manifesto ou arquivo físico alterado.
- Diagnóstico: rotas sem método agrupadas separadamente; importação manual pode recuperar vínculos explícitos ausentes de mesmo ID/versão/hash, preservando etapas locais e resultados. Nenhuma inferência de sintoma ou tensão.

### v0.5.17 — revisão da bancada (28/12/2026)
- Engrenagem Configurações reúne aparência, camadas, opções do painel, atalhos, salvamento e administração técnica; dados técnicos e listagens protegidas não ocupam o inspector.
- Modos Placa/Dividido/Esquema em botões diretos; pesquisa, grandeza e Diagnóstico na barra da placa; zoom, rotação, espelho, enquadramento e histórico na área inferior do leitor. Atalho / para pesquisa; Shift+F10 e setas para ações da seleção; F/M preservados.
- Diagnóstico sem cabeçalho repetido nem botão de localização duplicado: selecionar etapa ou sinal focaliza o alvo. Próximo/anterior no cabeçalho, valor em destaque, avaliação por caso, fonte recolhível e acesso explícito ao PDF vinculado pela referência original (não promete página exata).
- Pinos, Redes, Medições e Diagnóstico são as abas principais; notas e reparos em Mais/contexto, extras dos pinos/redes recolhidos. Nenhum registro, schema, relação elétrica ou documento é removido. Biblioteca com navegação mais compacta; organização física preservada.
- Fotografia de placa e catálogo de aulas fora desta versão. Compilação/publicação continuam sujeitas à autorização específica.
- Abertura unificada de BV, PDF e compactados, reutilizando a validação de entradas e associação explícita; opção redundante de PDF removida da barra. Painel fixo ajustável por arraste/teclado (320 px padrão, mínimo 260 px quando há espaço e máximo 50% em janelas largas), duplo clique restaura, largura lembrada; seletor direto Fixo/Flutuante/Recolhido e minimizar flutuante.
- Biblioteca: alternância gráfica/compacta visível, notebooks em lista quando não há preferência explícita, lembrança da pasta no mesmo acervo, imagens locais licenciadas quando correspondentes à identidade, duplo clique/Enter e menu contextual de detalhes.

## v0.5.18 — bancada e sessões (em validação)
- Confirmação na própria linha, navegação por etapa sem voltar ao topo e uma única ação Copiar sessão (todos os roteiros da OS, valores e observações; valores registrados sem conferência aparecem como não conferidos).
- Acesso discreto a casos/OS; resultados separados por caso e versão e incorporados ao laudo, com referência histórica preservada.
- Standby e Pós-standby nas tensões; condição específica e origem em opções avançadas. Indicação de divergência sem atribuir medidas a pads não confirmados.
- Barra de navegação ajustada ao espaço disponível, limpar por ícone e notificações temporárias em vez de rodapé permanente.
- Atualizações dos JSON da pasta com confirmação, proteção de novos registros editados localmente e preservação de conflitos.
- Compilação Windows e ZIP web via validação integral; não publicar sem autorização.
- Diagnósticos dinâmicos: nome, ordem e grupos opcionais no JSON; abas START/Circuitos preservadas; inclusão e edição protegidas, reordenação, exclusão explícita incremental e compatibilidade dos vínculos antigos.
- Migração segura de resultados quando apenas metadados mudam; definições alteradas ou excluídas mantêm seu histórico separado. Exemplo sintético e especificação: TECHNICAL_V0518_DIAGNOSTICS.md.

- Sessão/OS: lista pesquisável de sessões da placa, criação independente, retorno a resultados anteriores e desfecho (em análise, resolvido ou não resolvido) com solução/observação pesquisável. O desfecho integra a cópia da sessão e não altera as referências técnicas.
- Biblioteca: administração agrupada, desativação mediante confirmação, reconexão da última pasta persistida e preservação integral dos arquivos/catálogo.
- Circuitos: somente métodos kind:circuit; Defeitos continua definido pelos JSONs. Prévia única dos JSONs técnicos do equipamento e aviso de medidas sem fase documentada nas condições avançadas.
- Histórico na própria janela Sessão / OS, com escopo nesta placa/todas as placas conhecidas do perfil local, pesquisa por OS, sintoma, componente, sinal, valor realmente medido, observações e solução; consulta somente leitura antes de retomar. O índice é derivado dos registros existentes; arquivos de referência, medições e OS ativa não são alterados pela consulta.
