# UPStation BoardView Studio

## v0.5.15 — autorização do proprietário em 28/12/2026
Implementar e compilar Windows/web na branch develop-v0.5 com [build], sem monitoramento prolongado. Não publicar ou alterar main/Pages; não acessar/reorganizar o acervo real. Conhecimento somente por SHA e evidência; manter resultados de caso separados e nunca alterar topologia. Ver TECHNICAL_V0515.md.

Development branch: develop-v0.5. Preserve develop-v0.4 as the tested baseline. Preserve main and public Pages.
Run npm install, npm run prepare:pdf, npm test. Verify Windows build and UI before release.
Read LIBRARY_SPEC.md before catalog work. Never commit user documents, BIOS, local paths, indexes or measurement records. Use synthetic fixtures.
Keep original board references and NET names; aliases are overlays bound to SHA-256. Do not infer voltage, pin function or electrical connectivity without evidence.
For local catalog tasks, start read-only, report uncertainty and duplicates, ask approval before copying or reorganizing originals.
v0.4 includes desktop, PDF, boardview, local library and diagnostics. Technical knowledge is external JSON: board-specific start sequences, reference measurements, repair history and shared IC diagnostics. Preserve evidence, per-step validation status and board hashes. ChatGPT/Codex author knowledge; the reader does not infer electrical facts. Instrument integration is out of scope. OCR and PDF-to-boardview conversion are separate external projects. Publish web and Windows together only after tests; preserve main until validation.

V0.5 scope: offline assisted batch import, identity candidates, explicit confirmation, copy-only organized folders, document associations and automatic loading of verified JSON records. Never infer identity solely from filenames; ambiguous cases require review. No publication until tested.

## V0.5.7 — regras vigentes
Leia PROJECT_STATUS.md, ROADMAP.md, CHANGELOG.md e TESTING.md antes de continuar. Priorize biblioteca por identidade de placa, interface compacta e estabilidade. Sem instrumentos de bancada, nova integração ou exportação específica para ChatGPT; preserve JSON técnico. Não compile ou publique sem autorização específica. Atualize documentação com cada etapa validada. Preserve código existente e dados locais.

## v0.5.8 — decisões do proprietário
Desenvolver em lotes testados na branch develop-v0.5; manter v0.5.7 pública intacta. Clique normal não desloca PDF por padrão; Ctrl+clique e Mostrar no PDF fazem localização explícita, com centralização e realce temporário da ocorrência exata. Sincronização automática opcional e sem GND. Priorize hierarquia física Categoria/Fabricante/Família-modelo/Código, documentos na mesma pasta confirmada, migração assistida copy-only, exclusão do catálogo reversível e sem remover originais. Não alterar esquema de registros técnicos ou publicar/empacotar sem autorização específica. Consultar requisitos atualizados no fim do ROADMAP.md e LIBRARY_SPEC.md, que superam decisões anteriores de vínculo virtual e layout 2 para o novo ciclo; não apagar o histórico.

## v0.5.8 — lançamento autorizado
Em 18/12/2026, proprietário autorizou compilar e publicar v0.5.8 web/Windows. Gerar pacote a partir do commit versionado, repetir auditoria, testes e teste do desktop empacotado antes de publicar; usar somente artefato validado e verificar checksum. Preservar v0.5.7, main e branches anteriores para rollback. Não publicar material privado.

## Estado vigente após lançamento
v0.5.8 publicada em 18/12/2026: [release](https://github.com/lucasmelo735-lgtm/upstation-boardview-studio/releases/tag/v0.5.8), [site](https://lucasmelo735-lgtm.github.io/upstation-boardview-studio/); `pages-v0.5.8` ativa. O lançamento anterior está preservado em `pages-v0.5.7` e nas releases. Consulte PROJECT_STATUS.md para retomar. Autorização concedida apenas para esta versão: não compilar/publicar próxima versão sem nova autorização específica.

## v0.5.9 — decisões vigentes
Desenvolvimento autorizado em lotes, v0.5.8 permanece pública. Sincronização automática do PDF desativada por padrão e acessível por texto/menu. Conflitos de identidade explícitos e correção somente por plano confirmado, sem sobrescrever documentos/manifestos. Organização em massa baseada em evidências, não inferir identificação elétrica por nomes ou referências; candidatos nunca são confirmação automática. Utilitários locais genéricos são permitidos, sem integração específica com ChatGPT ou envio externo de conteúdo do acervo. A entrada em compactados exige limites, verificação de arquivos e segurança. Preserve registros por hash, originais e possibilidade de rollback. Leia o estado vigente no início de PROJECT_STATUS.md, LIBRARY_SPEC.md e ROADMAP.md. Não empacotar/publicar v0.5.9 sem nova autorização.

## v0.5.9 — compilação autorizada
Em 18/12/2026, proprietário autorizou compilar v0.5.9; publicação ainda separada. Usar [build-v059], repetir auditoria, testes e testes do pacote Windows, gerar ZIP web e checksums, manter v0.5.8 pública. NC e variantes explícitas destacam pads sem ligações lógicas, sem alterar geometria, paleta ou layout.

## v0.5.10 — desenvolvimento autorizado em 19/12/2026
Integrar fichas de candidatos somente como descoberta por código/categoria e hashes, seleção manual explícita; preservar manifestos confirmados e registros técnicos. Não copiar/modificar acervo do proprietário. Priorizar biblioteca compacta, estabilidade e funcionamento offline; modo técnico por padrão, modo completo opcional, sessão manual e Ctrl+S; ações de gravação técnica explícitas e preferências protegidas. Não publicar/compilar esta versão sem autorização específica. Usar workflow exclusivo de testes [test-v056]. Dados privados e amostras reais nunca entram no Git.

## v0.5.10 — compilação autorizada em 19/12/2026
Proprietário autorizou compilar, não publicar. CI de testes 50557656028, commit 6015e912b8902ac51769f2aa28e853f8f56e0bdd: 107/107 lógica e 34/34 UI Windows, zero falhas ou omitidos. Usar workflow [build-v0510], repetir testes, validar desktop empacotado, gerar EXE portátil, ZIP web e checksums. Preservar v0.5.9 pública. Ensaio real de cintilação e associação do Explorer ainda pendentes.


## v0.5.11 — desenvolvimento autorizado em 21/12/2026
Preservar v0.5.10 pública, biblioteca local e arquivos privados. Testar em develop-v0.5 [test-v056]. Sem empacotamento/publicação sem autorização específica. Manter confirmação manual de identidade e registros vinculados a SHA-256; não inferir dados técnicos. Revisar PROJECT_STATUS.md, CHANGELOG.md, TESTING.md e ROADMAP.md.

## v0.5.12 — desenvolvimento e compilação autorizados
Proprietário autorizou desenvolver e compilar web, Windows portátil e instalador. Não publicar, alterar main/Pages ou acervo. Visual bancado em geometria original, sem inferir dados elétricos. Roteiros separados, status e observações com remoção reversível; referências técnicas continuam distintas. Usar [build] com workflow de validação e auditoria. IA local, extração automática de componentes e sequências do PDF fora desta versão.

## v0.5.14 — implementação, testes e compilação autorizados
Proprietário autorizou v0.5.14 e solicitou somente envio de link do GitHub Actions, sem aguardar testes ou compilação. Usar [build] na develop-v0.5, testes Windows bloqueiam empacotamento se houver falhas. Não publicar, alterar main/Pages ou biblioteca real. Grade/lista e aliases visuais sem fundir chaves/revisões nem confirmar candidatos; preservar fluxo copy-only e SHA. Ativos locais com licenças e créditos. Sem IA, texturas ou exclusão em massa.

## v0.5.16 — continuidade autorizada em 28/12/2026
Proprietário autorizou dar continuidade após o envio da versão e a informação de que a compilação ainda não havia sido iniciada. Executar compilação Windows portátil/instalador e ZIP web pela develop-v0.5 [build], com validações completas bloqueando artefatos se houver falhas. Não publicar, alterar main/Pages ou acervo real. Preservar correções, medições e dados locais; não inserir arquivos de placas no Git.

## v0.5.17 — implementação e compilação autorizadas em 28/12/2026
Proprietário autorizou revisão integral de usabilidade e compilação Windows/web em develop-v0.5 com [build]. Abertura unificada, painel fixo redimensionável, flutuante/recolhido, referências independentes e navegação compacta. Não publicar, alterar main/Pages ou acervo; dados e fotos de placas fora do Git. Testes e auditorias obrigatórios antes de artefatos.
