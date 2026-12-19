# UPStation BoardView Studio

Aplicativo de bancada para boardviews, esquemas PDF e pesquisa no acervo local. Esta documentação é da branch de desenvolvimento `develop-v0.5`; a versão estável permanece separada.

## Versão pública v0.5.8 — 18/12/2026

- [Abrir versão web](https://lucasmelo735-lgtm.github.io/upstation-boardview-studio/)
- [Windows x64 portátil](https://github.com/lucasmelo735-lgtm/upstation-boardview-studio/releases/download/v0.5.8/UPStation-BoardView-Studio-0.5.8-Windows-x64-Portatil.exe)
- [ZIP web](https://github.com/lucasmelo735-lgtm/upstation-boardview-studio/releases/download/v0.5.8/UPStation-Web-v0.5.8.zip)
- [Release e notas](https://github.com/lucasmelo735-lgtm/upstation-boardview-studio/releases/tag/v0.5.8)
- [SHA256SUMS.txt](https://github.com/lucasmelo735-lgtm/upstation-boardview-studio/releases/download/v0.5.8/SHA256SUMS.txt)

Versão validada em 114 testes automatizados (82 lógica, 27 interface, 5 desktop empacotado). GitHub Pages atualizado no mesmo endereço, a partir de `pages-v0.5.8`; versão e carregamento confirmados em navegador. A [v0.5.7 anterior](https://github.com/lucasmelo735-lgtm/upstation-boardview-studio/releases/tag/v0.5.7), sua branch estática e main foram preservadas. As notas de desenvolvimento abaixo mantêm os estados históricos.

## Windows

Baixe o executável portátil da release pública. A distribuição não possui assinatura de código. O teste automatizado do aplicativo empacotado não substitui o teste manual do executável portátil em bancada.

O aplicativo usa Electron, Chromium e PDF.js incluído no pacote. O executável portátil dispensa instalação e guarda o perfil de trabalho na máquina Windows em `%APPDATA%/upstation-boardview-studio`. O perfil contém configurações, biblioteca, sessões e anotações. Medições, aliases e roteiros também ficam em arquivos JSON separados em `records/<SHA-256>`. Preserve essa pasta ao migrar ou limpar o perfil e exporte sessões importantes em JSON antes disso.

## Biblioteca

A biblioteca de pastas é opcional e está disponível na versão desktop. O leitor funciona normalmente sem ela. Em **Biblioteca**, selecione a pasta ativa e use **Atualizar catálogo** na primeira leitura e após mudanças. A pesquisa inclui nomes de arquivos, placa, revisão, modelos compatíveis, componentes, NETs e texto de PDFs. PDFs digitalizados sem camada de texto continuam disponíveis por nome; não há OCR.

Abra ou arraste esquemas e boardviews, ou selecione **Importar material técnico** para reunir documentos do mesmo equipamento. Revise as pistas de identificação e confirme fabricante, família e código da placa. Categoria, revisão, modelos e observações são opcionais e pesquisáveis. Em resultados sem identificação confirmada, use **Catalogar**; para reunir documentos dispersos, selecione-os em **Arquivos e conteúdo** e use **Organizar selecionados**. Novas importações propõem cópias em fabricante/família/código da placa e mantêm os originais intactos. Pastas legadas continuam legíveis. A lista de modelos compatíveis pode ser editada (inclusive removida) sem mover a pasta. Confira o destino antes de confirmar.

Somente esquemas PDF e boardviews reconhecidos entram no catálogo e na análise de duplicados. BIOS, firmware, arquivos binários e compactados ficam fora dessa função. Abra **Acervo existente e alterações** para consultar a última varredura. Fontes indisponíveis conservam os registros anteriores. **Organizar acervo** sugere duplicatas por SHA-256, com quarentena reversível apenas mediante confirmação. O índice SQLite pode ser reconstruído sem apagar a identificação, as medições ou os registros técnicos. Em uma pasta de equipamento confirmada e única, os registros também podem ser espelhados em `Registros_UPStation/<SHA-256>`. Veja [LIBRARY_SPEC.md](LIBRARY_SPEC.md) e [CATALOGACAO_CODEX.md](CATALOGACAO_CODEX.md).

## Uso na bancada

Use o seletor de área de trabalho para alternar entre boardview, PDF ou os dois. O leitor PDF inclui abas, navegação por página, zoom, busca textual e marcadores com notas. Transfira o termo entre os leitores pelos controles de busca. Confira o ponto e a revisão antes de usar uma correspondência como referência de bancada.

Abra o site do GitHub Pages, carregue um arquivo compatível e pesquise por NET, referência ou referência.pino. Para XZZPCB, a vista integral mantém o arranjo exportado; TOP/BOTTOM são inferidos somente quando as camadas externas 1 e 16 estão em regiões separadas. Nos demais formatos, as faces vêm do leitor do arquivo; TOP é a vista inicial quando disponível. Confira a orientação usando um componente conhecido antes de medir. Os números das camadas são IDs do arquivo, não uma afirmação da pilha física.

- Zoom com scroll, mover arrastando, girar e espelhar pela barra.
- Clique em pad/via para selecionar; clique em trilha para selecionar NET; a lista de pads permite localizar pontos alternativos.
- Registre tipo, valor, unidade, condição e observação. A sessão fica no perfil local, vinculada ao SHA-256 do arquivo. O aplicativo restaura o último boardview decodificado sem chave e as abas PDF.
- Exporte a sessão completa em JSON. Importe roteiros técnicos em JSON no formato abaixo para destacar os pontos solicitados.
- Não há IA/API embutida nem envio de arquivos: tudo é processado localmente. Não há servidor MCP nesta versão.

```json
{"board":{"sha256":"copie o SHA-256 do JSON exportado"},"requests":[{"pointId":"p0","instruction":"Medir tensão em standby"}]}
```

Use IDs reais do JSON de contexto, jamais adivinhe. O programa recusa roteiros de outro arquivo e valida cada ID. Para resistência, continuidade e modo diodo confirme a placa desenergizada. O arquivo de layout não garante continuidade física ou tensão esperada.

## Compatibilidade

| Extensão | Variantes |
| --- | --- |
| .pcb | XZZPCB V1.0 |
| .cad | GenCAD 1.4, Mentor CAD Panel |
| .brd | Test_Link (incluindo variantes obfuscadas), BRDOUT/BRD2, Cadence Allegro (15–17 conforme variante), TopTest (experimental, sem companion) |
| .bvr | BVRAW 1 e 3 |
| .bv | Banco Access BV |
| .bdv | HONHAN, texto e obfuscado |
| .fz | Allegro extracta zlib; RC6 exige chave autorizada |
| .tvw | Tebo-ICT View |
| .cae | Experimental, recipiente FZ/RC6 com chave autorizada |

O leitor identifica o conteúdo, não apenas a extensão. Nem todos os arquivos contêm trilhas, vias ou camadas; ausência de geometria não significa ausência de conexão. Não são desenhadas trilhas fictícias. Camadas de início/fim de vias não informadas pelo parser são exportadas como null; pads sem dimensões têm marcadores aproximados. Unidades assumidas ou desconhecidas são identificadas no JSON. Não há suporte universal a todos os fabricantes e versões. Arquivos ASC separados, companions e arquivos compactados não são aceitos nesta versão. Arcos podem ser aproximados por segmentos; planos/preenchimentos não são garantidos. Nenhum arquivo de placa de fabricante, chave privada ou histórico privado é distribuído.

Testes locais com exemplos públicos de BoardLoupe (não incluídos no repositório) confirmaram BRD2, Test_Link, BVR1/3, BV, CAD Panel, GenCAD (4.715 segmentos, 416 vias), FZ zlib e RC6 com chave sintética, TVW (4.760 segmentos, 416 vias). BDV validado em exemplo sintético local plain/obfuscado. Allegro e TopTest integrados, sem validação local específica nesta versão.

## Desenvolvimento

Use Node.js 24 e execute:

```sh
npm ci
npm run prepare:pdf
npm test
npx playwright install chromium
npm run test:ui
npm start
npm run build:win
```

O build Windows produz o executável portátil em `dist/`. A rotina de CI executa os testes de interface no Chromium e no Electron, inclusive no aplicativo Windows empacotado antes de disponibilizar o artefato. Os testes usam materiais sintéticos.

Para validação com arquivos autorizados mantidos fora do repositório:

```sh
node tests/parser.test.mjs /caminho/privado/placa.pcb
node tests/formats.test.mjs /caminho/local/de/exemplos-autorizados
```

A variante web pode ser servida por HTTP local depois de `npm run prepare:pdf`. Use `?demo=1` para abrir a placa sintética. A biblioteca de pastas requer o aplicativo desktop. Veja THIRD_PARTY.md para créditos e licenças.


### v0.5 preview
- Desktop: importar por seleção ou arraste, confirmar identificação, copiar para a estrutura Categoria/Fabricante/Modelo/Placa/Revisão e detectar cópias por SHA-256.
- Atualização incremental do índice; revalidação completa opcional. Auditoria local com pausa/retomada durante a sessão.
- Abrir equipamento: manifesto confirmado, boardview/esquema verificados e conhecimento técnico compatível com o hash da placa.
- Quarentena separada e restaurável, sem exclusão definitiva. Os arquivos originais de fontes protegidas não são alterados.
- Web: visualizador e diagnóstico local; organização de pastas e SQLite requerem o desktop.
- Build e publicação de preview v0.5 somente após testes, inclusive do executável empacotado.

### v0.5.1 — Navegação
- Zoom com âncora no cursor e escalas relativas ao enquadramento, independentemente das unidades da placa.
- Arraste com qualquer botão do mouse; clique esquerdo para selecionar. Clique direito não altera a seleção.
- Face alinhada, rotação e espelhamento preservam centro e magnificação. F ajusta; R gira; M espelha; 0/1/2 alternam faces; +/− aumentam/reduzem o zoom (com foco na placa).
- Índice espacial reduz geometria desenhada e pesquisada quando ampliada. As referências não são inventadas; as seleções e registros permanecem vinculados ao SHA-256.

### v0.5.2 — visualização de NET
O pad selecionado fica amarelo, os demais pontos da mesma NET ciano e os não relacionados cinza; uma busca por componente usa azul. O destaque segue a geometria real do pad. Quando a NET não possui segmentos de cobre extraídos, o modo automático apresenta ligações tracejadas entre pads confirmados da face visível, **sem representar o caminho físico**. Há modos sempre/ocultar, enquadramento da NET e navegação para pads da outra face. Para redes muito grandes, limita-se o desenho a 100 ligações próximas ao ponto selecionado, sem limitar a associação elétrica ou a exportação.

### v0.5.3 — corpos dos componentes
Contornos por componente fornecidos pelo arquivo são preservados; limites declarados também são aproveitados. Quando o formato só fornece pads, o leitor desenha um corpo esquemático estimado por orientação e posição dos pads, identificado como aproximado. Não representa dimensões mecânicas garantidas, tipo de encapsulamento ou conexões inferidas. Referências são centralizadas e dimensionadas; pino 1/A1 identificado somente quando explícito e com espaço visual. Clique no corpo para selecionar o componente sem selecionar a NET; clique nos pads para medir. Alternativas para ocultar os corpos e as marcações. Em NETs extensas, o modo automático mostra até oito ligações lógicas mais próximas; modo ampliado mantém até cem e a lista/exportação continuam completas dentro dos limites existentes.

### v0.5.4 — interface e ligações lógicas

- Menu flutuante **Visualização** (sem coluna esquerda fixa), pesquisa na barra da placa e painel de diagnóstico recolhível, inclusive com PDF aberto.
- Fundo grafite, superfície PCB apenas quando há contornos fechados no arquivo, corpos verde-oliva, pads metálicos, referências âmbar e numeração dos pads conforme o zoom. Cores locais personalizáveis e opção de restaurar padrão.
- **Automático** usa ligações lógicas quando não há cobre extraído para a NET. **Netweb** mostra ligações radiais de todos os pads visíveis da NET a partir do pad selecionado (ou primeiro visível). **Constellation** usa uma cadeia espacial de todos os pads visíveis da mesma NET. **Ocultar** desativa as ligações tracejadas. Nenhum limite artificial de 8/100 ligações nem de 250 pontos na lista da NET.
- Linhas tracejadas indicam apenas associação confirmada à mesma NET, nunca um percurso físico; trilhas contínuas continuam sendo exclusivamente a geometria extraída do boardview. Pads fora da face atual continuam acessíveis pela lista.
- Preview Web e executável Windows x64 somente após testes unitários, Chromium, Electron e teste do pacote Windows; versão estável na raiz preservada e materiais privados excluídos.

### v0.5.5 — preparação (sem publicação)
- Abas de boardview por SHA-256, recuperação de até 12 placas não criptografadas / 250 MB e fechamento independente dos PDFs. As chaves autorizadas nunca são armazenadas.
- Comparação lado a lado com componentes, contornos, cobre extraído, vias, faces, zoom/pan relativos opcionais e busca por termo original. Correspondências textuais não comprovam equivalência elétrica.
- Aparência em janela separada, identidade vermelha aprovada; inclusão de ícone no pacote web e EXE.
- Roteiros por estágio com conclusão manual, resultado, ordenação e seleção do ponto; medições observadas e referências informadas são separadas. A diferença numérica só é exibida para ponto, tipo, condição e unidade iguais.
- Histórico de reparos e conhecimento técnico com evidências e estados distintos. Sessão JSON importada por hash exato sem sobrescrever itens locais conflitantes.
- PDFs independentes até associação explícita ou abertura de equipamento confirmado; um PDF pode estar vinculado a várias placas.
- Pesquisa técnica na placa ativa, seus registros, PDFs abertos e catálogo desktop. Anexos locais (12 MB por arquivo / 64 MB total) e backup de registros, configurações, vínculos e anexos. O acervo original, índice SQLite e cópias recentes devem ser preservados separadamente. A restauração preenche dados ausentes e relata conflitos.
- O fluxo de validação da v0.5 só é disparado manualmente. As novas alterações aguardam autorização para testes de runtime, empacotamento e publicação; não são uma versão estável validada.

A compilação da v0.5.5 pode ser autorizada por execução manual ou commit de desenvolvimento com o marcador `[build-v055]`. O fluxo gera artefatos de validação e SHA-256, sem publicar release ou modificar GitHub Pages. A publicação é uma etapa separada.

### v0.5.6 — leitor PDF contínuo e melhorias de bancada (em desenvolvimento)

- PDF.js offline agora usa o visualizador completo, com camada de texto selecionável, rolagem contínua, zoom ancorado no cursor (Ctrl+scroll), mão, pinça, ajuste à largura/página, rotação, tela cheia, miniaturas, sumário e navegação por links internos. Os controles de busca incluem próxima/anterior, palavra inteira e distinção de maiúsculas. Os resultados de página são limitados a 200; os realces de busca do PDF.js funcionam no documento.
- Soltar PDF na área de trabalho abre o documento. A área de importação da biblioteca mantém seu fluxo de catalogação explícito. O limite de abertura de PDF passou a 256 MiB, mas a leitura do arquivo ainda é integral para hash; indexação de conteúdo permanece limitada a 100 MiB. Não é OCR.
- Nova janela abre uma segunda visualização do mesmo documento com página, zoom e rotação independentes. O estado é local; o vínculo exige SHA-256 confirmado. Reunir ao Studio retorna à janela principal com o estado de leitura. As notas são compartilhadas pelo hash. No desktop, apenas a rota exata de janela PDF é permitida; links externos e acesso a rede continuam bloqueados.
- Marcações coloridas em texto e notas são armazenadas como sobreposições locais, sem alterar o original. Captura da página/região é exportada como PNG ou copiada quando a área de transferência permite.
- BoardView: quatro estilos de cor originais ajustáveis e destaque das NETs efetivamente registradas nos pads de um componente; nenhuma conectividade inferida.
- SQLite: índice derivado FTS5 de trigramas com migração e fallback de busca literal, preservando referências parciais e restringindo a busca à biblioteca ativa. A primeira migração do índice pode demorar conforme o acervo.

**Validação:** preparação dos arquivos PDF.js e testes de lógica/fixture; novos testes de interface web e desktop definidos para verificar arrastar/soltar, seleção, zoom, páginas contínuas, janelas e retorno ao Studio. Não iniciar aplicativo nem compilar antes da autorização. O marcador da próxima compilação é `[build-v056]`. O EXE v0.5.5 é preservado.

**Próximas etapas:** isolamento visual de circuito, régua com unidades comprovadas, favoritos/filtros; casos individuais de reparo com medições antes/depois e referências segregadas; fila de revisão de acervo, checkpoints de varredura/indexação, prévias e gestão de memória de vários documentos grandes; lupa, exportação nativa de páginas PDF e restauração da lista de janelas após reinício. BIOS permanece fora do escopo.

## Escopo de fechamento da v0.5.6

Candidata em desenvolvimento, ainda sem validação integrada ou nova compilação. Inclui leitor PDF contínuo e janelas independentes, abertura conjunta de documentos e pastas, ZIP sem senha (store/deflate, CRC32, limites de extração), sessões de reparo opcionais com OS e medições antes/depois, prévias do acervo, fila de revisão, pausa e checkpoints de indexação, favoritos, isolamento visual e régua. O catálogo não indexa arquivos compactados diretamente.

Para a v0.5.7 ficam a extração de páginas PDF preservando texto/vetores, RAR, 7Z e compactados com senha. Sem integração de IA nem exportação dedicada a serviços de IA. O intercâmbio JSON técnico permanece separado.

Antes de distribuir: revisar persistência e recuperação, executar testes unitários e de interface web/Windows, validar abertura conjunta e arquivos ZIP inválidos, testar fechamento e restauração de janelas, conferir sessões antes/depois e biblioteca opcional. Compilar e publicar somente conforme autorização; preservar a versão estável e não incluir documentos técnicos particulares.


### Melhorias finais da v0.5.6 — pendentes de validação integrada

- Menu de atalhos, navegação sequencial entre pads da NET, indicador de gravação pendente/falha e desfazer/refazer em memória (notas, marcadores e exclusão de medições).
- Rótulos opcionais das últimas medições observadas do atendimento ativo, com condição e fase antes/depois; até 200 rótulos simultâneos, sem limite adicional de armazenamento. Referências não são apresentadas como medições observadas.
- Pontos de teste rápidos reutilizam favoritos e etapas do roteiro, incluindo vias; a conclusão permanece manual.
- Electron: recuperação de posição das janelas após remoção de monitor ou mudança de área de trabalho. Estados minimizado, maximizado e tela cheia são respeitados.
- Backups locais desktop: até cinco versões anteriores por SHA-256 e tipo de registro, consulta e exportação JSON, restauração explícita com validação de dependências entre casos, medições e sessão ativa. Cópia de segurança adicional no armazenamento local antes da substituição; até cinco cópias novas por placa/tipo após restauração bem-sucedida. Não substitui backup externo do acervo.
- Índice de pontos por placa e reutilização do canvas da lupa; ganhos de desempenho ainda não medidos.

**Checklist de validação:** `npm test`, preparação offline do PDF.js, testes Chromium e Electron, verificação de restauração e falhas de gravação, navegação entre faces, rótulos em placas grandes, atalhos e desfazer/refazer. Testar também remoção de monitor físico no Windows. A compilação manual com `[build-v056]` gera artefatos e checksums, sem publicação automática. Nenhuma documentação privada deve ser incluída.

**Revisão de segurança:** Electron 45.8.1 e resolução explícita de tar 8.0.2 (dependência de compilação). A compilação rejeita avisos altos/críticos; os avisos moderados restantes são da cadeia de ferramentas de build e devem ser acompanhados. A janela independente utiliza preload sem ponte da biblioteca e desvincula o opener; conserva a sincronização local via BroadcastChannel. A restauração aguarda as gravações pendentes e interrompe o autosave durante a substituição. A validação Windows inclui restauração de uma medição e tentativas de navegação indevida.

### Biblioteca por placa (em desenvolvimento v0.5.7)
No desktop, escolha **Arquivos e conteúdo**, selecione o boardview e os esquemas no catálogo, clique em **Vincular selecionados** e confirme identidade e evidência. Os originais permanecem onde estão. O resultado passa a aparecer em **Placas**, e pode ser fixado em **Favoritos** ou retomado em **Recentes**. O Studio verifica hashes ao abrir e indica documentos indisponíveis; alternativas continuam disponíveis. A posição do PDF é lembrada por equipamento e hash; os dados técnicos já existentes continuam separados por SHA-256.

O padrão de novas pastas v0.5.7 é `Sony/PlayStation/EDM-010`, por exemplo. Boardview e esquema ficam juntos; revisão e modelos não geram subpastas. Variantes conhecidas divergentes exigem escolha compatível; JSONs técnicos adjacentes só são copiados quando o hash da placa corresponde, após revisão do plano. A associação virtual é auxiliar. Nenhuma migração automática do acervo legado.

### Compactados (v0.5.7 em desenvolvimento)
Use **Abrir compactado** ou arraste o ZIP/RAR/7Z na área de trabalho. Escolha os boardviews/esquemas internos; executáveis, links e outros arquivos não entram na seleção. Para RAR/RAR5 e 7Z no Windows instale o [7-Zip oficial](https://www.7-zip.org/) **26.06 ou posterior**, no caminho padrão. Abertura ZIP sem senha funciona diretamente na web e no desktop (também no leitor PDF independente). RAR/7Z web, senhas, ZIP64, volumes multipartes e indexação virtual das entradas ainda não disponíveis. Não move nem altera originais; os documentos são abertos sem extração permanente para o acervo. Limites: 128 MiB por RAR/7Z, 256 MiB por ZIP e por saída selecionada; 100 documentos/512 MiB por abertura conjunta. Esta funcionalidade ainda não está na versão pública.

**Indexação retomável (v0.5.7 em desenvolvimento):** durante Atualizar catálogo, use Pausar/Retomar ou Cancelar indexação. O progresso confirmado permanece no índice SQLite; Atualizar catálogo reaproveita hashes válidos e documentos concluídos mesmo após reiniciar. O cancelamento ocorre em pontos seguros, incluindo entre páginas de PDF, e nunca interpreta uma varredura interrompida como remoção de arquivos. Revalidar SHA-256 força uma nova leitura.

**Revisão guiada (v0.5.7 em desenvolvimento):** em Biblioteca → Fila de revisão, pesquise o código, use Ver candidatos e marque apenas os arquivos conferidos. Revise a identificação e destino antes de confirmar. O código no nome é uma pista, não prova de identidade. A organização copia os documentos para a pasta da placa, sem modificar a origem.

**Sessão e medições:** Fechar equipamento encerra os documentos do equipamento confirmado, sem apagar registros. Ao reabrir o mesmo par de hashes, recuperam-se também o modo boardview/PDF, divisão e painéis. No inspector, a aba e a etapa de diagnóstico são lembradas por placa; em Medições, filtre por seleção/referências ou expanda a lista. O backup técnico leva preferências válidas, não os arquivos da biblioteca.

**Estabilização v0.5.7:** origens já consolidadas deixam a fila quando caminho, SHA-256 e destino confirmado continuam válidos; as demais continuam disponíveis para revisão. A pesquisa da placa apresenta coincidências exatas primeiro e resultados adicionais sob demanda. PDFs inativos liberam recursos e recuperam estado ao voltar à aba. Sessões recuperáveis têm limites locais (12 placas/250 MiB e 12 PDFs/512 MiB, arquivo ativo prioritário); isso não altera a biblioteca nem limita todos os recursos do processo. Em telas baixas, barras do leitor têm rolagem horizontal, sem excluir ações.

## Candidata v0.5.7 — compilação autorizada
![Monograma UPStation BoardView Studio](assets/icon.png)

A v0.5.7 recebe identidade visual minimalista aprovada pelo proprietário e consolida as melhorias documentadas. [Compilação/validação Windows e prévia web](https://github.com/lucasmelo735-lgtm/upstation-boardview-studio/actions/workflows/validate-v05.yml) usa o marcador autorizado `[build-v057]`, gera artefatos e SHA-256 sem modificar a versão pública. O pacote é portátil, x64, sem assinatura digital; baixar pela seção Artifacts após aprovação dos testes, mediante autenticação GitHub se solicitada.

**Compilação v0.5.7 validada:** [run 50308881869](https://github.com/lucasmelo735-lgtm/upstation-boardview-studio/actions/runs/50308881869) · [artefato com executável, ZIP web e checksums](https://github.com/lucasmelo735-lgtm/upstation-boardview-studio/actions/runs/50308881869/artifacts/17230529684). 71 testes de lógica, 23 de interface e 5 desktop empacotados aprovados. O artefato fica disponível por 30 dias e pode exigir login. A versão pública permanece inalterada.

## v0.5.8 — em desenvolvimento
Feedback da bancada orienta a próxima versão: navegação explícita placa→PDF por Ctrl+clique ou Mostrar no PDF, sincronização automática opcional (desligada por padrão), realce temporário e centralização da ocorrência nativa, sem alterar zoom. A seleção de GND não forma linhas lógicas. Primeiro lote aguarda validação integrada de interface. Planejamos compactar o PDF, modo limpo, painel de pads e biblioteca física em Categoria/Fabricante/Família-modelo/Código, com presets e migração assistida. Consulte ROADMAP.md e LIBRARY_SPEC.md; a versão pública ainda é v0.5.7.

**Segundo lote v0.5.8 (desenvolvimento):** leitor com abas + barra principal compactas; menu ⋯ para ferramentas secundárias, botão recolher/restaurar a barra, Ctrl+F abre a pesquisa temporária, F3/Shift+F3 percorre ocorrências, contador abre lista de páginas. No modo limpo a pesquisa iniciada pela placa mostra somente faixa de resultados temporária; clique no x para recolher. Voltar ao ponto antes da busca restaura a página/zoom/rotação/posição durante a sessão. Preferência do modo limpo independente entre leitor integrado e janela separada. Primeiro lote aprovado no CI Windows; novo layout ainda em teste integrado. A v0.5.7 pública segue intacta.

**Terceiro lote v0.5.8 (desenvolvimento):** biblioteca física por Categoria / Fabricante / Família-modelo / Código da placa, presets em cascata, pesquisa por nome/código/aliases e consolidação assistida. Boardview e PDF somente são abertos como conjunto quando estão na mesma pasta confirmada, com revisão compatível. Vínculos antigos são preservados para migração sem alterar originais. Documentos ou equipamento podem ser removidos apenas do catálogo e restaurados em Gerenciar acervo > Itens removidos do catálogo; exclusões sobrevivem à reindexação. 74 testes locais passaram; CI Windows deste lote pendente. Versão pública permanece v0.5.7.

**Quarto lote v0.5.8 (desenvolvimento):** abra Biblioteca > Navegar por pastas para explorar categorias e fabricantes, com contagem de placas e pesquisa dentro do ramo escolhido; use o caminho acima da lista para retornar. Detalhes de uma placa confirmada permitem abrir a pasta física no gerenciador de arquivos. Recuperação técnica automática não carrega duplicatas da placa e esquema em memória. Corrigido carregamento do módulo de biblioteca no desktop. 77 testes locais aprovados, validação de interface Windows pendente. A versão pública segue v0.5.7.

**Quinto lote v0.5.8 (desenvolvimento):** inspector de Pads/NETs passa a linhas de pino, NET e face, com seleção destacada, tooltip completo, acesso à lista extensa por rolagem e filtro que permanece ao navegar. A tela monta somente uma janela pequena da lista, sem cortar os dados. Os legados ficam na pesquisa global e revisão, fora da árvore consolidada. 78 testes locais aprovados; UI Windows pendente. Sem nova versão pública.

**Sexto lote v0.5.8 (desenvolvimento):** em Documentos e alternativas, edite os modelos compatíveis ou organize a pasta completa para corrigir categoria e família (fabricante, código e revisões protegidos). Confirme o destino vazio; a origem permanece no catálogo até ser ocultada explicitamente, sem apagar arquivos. Registros e preferências compatíveis são preservados por hash, e divergências exigem revisão. Lote anterior aprovado (79 lógica + 27 UI); sexta etapa 81 testes locais aprovados e Windows pendente. Versão pública v0.5.7.

**Validação do sexto lote:** [CI Windows 50351687202](https://github.com/lucasmelo735-lgtm/upstation-boardview-studio/actions/runs/50351687202) — 109 testes aprovados, sem falhas nem omitidos. Build/publicação não executados. A v0.5.7 pública segue intacta.

## Candidata v0.5.8 — lançamento autorizado
A compilação v0.5.8 foi autorizada. O pacote portátil Windows x64 e o ZIP web serão publicados após aprovação da suíte e checksums; a v0.5.7 anterior fica disponível como rollback.

**Compilação v0.5.8 validada:** [run 50352458744](https://github.com/lucasmelo735-lgtm/upstation-boardview-studio/actions/runs/50352458744) · [artefato](https://github.com/lucasmelo735-lgtm/upstation-boardview-studio/actions/runs/50352458744/artifacts/17251419702). 114 testes aprovados. A publicação promove somente os pacotes deste artefato, sem recompilar.

**Publicação concluída:** [release](https://github.com/lucasmelo735-lgtm/upstation-boardview-studio/releases/tag/v0.5.8) e [workflow Pages](https://github.com/lucasmelo735-lgtm/upstation-boardview-studio/actions/runs/50353860380) aprovados. A versão pública vigente é v0.5.8; os estados anteriores acima são históricos.

## v0.5.9 — desenvolvimento iniciado
A v0.5.8 segue pública. O novo controle **Auto: sim/não** no leitor PDF e a opção no menu Pesquisa deixam a sincronização automática clara (padrão desligado). Na biblioteca, **Organização em massa** lista propostas baseadas no catálogo atualizado. Abra cada grupo, confira os documentos e marque até dez propostas elegíveis; revise todos os destinos antes da confirmação. Candidatos ambíguos ficam em revisão individual. A primeira etapa só oferece aprovação em massa de propostas após conferência humana para códigos EDM e HAC/HEG/HDH com evidência textual concordante. **Compactados** inventaria ZIP/RAR/7Z e lista material técnico ao solicitar; não extrai nem vincula entradas em massa. Pode corrigir a identidade de uma pasta confirmada inteira por cópia; revisão protegida e originais preservados.
Para inventário/revisão local sem modificações às fontes use `node scripts/catalog-review.mjs "D:\Acervo" "E:\Revisao" 0 5` no repositório local com dependências e PDF.js preparados; ambas as pastas devem existir e ser disjuntas. O relatório e SQLite ficam na pasta de revisão, mantenha-os privados. Sem importação automática nem envio externo; aplicação exige revisão e confirmação no Studio.

### v0.5.9 — desenvolvimento (não publicada)
Em Gerenciar acervo, atualize o catálogo. **Organização em massa** revisa candidatos de arquivos e pastas existentes; aprovação pode executar ou enfileirar. **Analisar compactados em massa** analisa até 50 contêineres por rodada, exibe agrupamentos, evidência e hashes e permite adicionar planos aprovados à **Fila de organização**. A fila permanece ao fechar/reabrir a aplicação; retome a execução ou retire um plano, sem apagar arquivos. Conflitos exigem revisão individual. A adesão da pasta canônica pode gerar apenas Identificacao.json, sem criar cópias; não altera conhecimento técnico. Compactados grandes no desktop (até 4 GiB) exigem 7-Zip oficial e espaço temporário suficiente; limites de extração e segurança permanecem. A ferramenta local `scripts/catalog-organize.mjs` utiliza o mesmo motor para relatório, aprovação e retomada; consulte CATALOGACAO_CODEX.md. O catálogo web permanece sem acesso a pastas locais. A versão pública continua v0.5.8; novos pacotes e publicação exigem autorização específica.
