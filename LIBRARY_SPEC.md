# UPStation local library v0.4
Original sources are read-only. Never upload private files or move/delete originals automatically.
Each source has a stable id, absolute local path and type (course, personal, incoming).
Catalog entries contain path, source, name, kind, size, mtimeMs, sha256 and change. The v0.5.5 desktop catalog accepts only schematics and boardviews; firmware and archives are out of scope.
Use SQLite as a rebuildable index, not the authoritative store of technician knowledge.
Store confirmed board identity (category, manufacturer, boardCode, revision and optional compatible models), source hashes and evidence in a separate board folder under the user-selected UPStation library.
Store measurements, aliases, diagnostic routes and future architecture templates as separate JSON files. Bind geometry-dependent data to board SHA-256. Never migrate across changed hashes without validation.
Uncertain identity remains unclassified. Duplicate hashes are reported, never deleted. Failed scans must retain prior records and mark them unavailable, not removed.
Course updates: compare successful scans, report added/modified/removed files, preserve technician records.
Organization: produce a dry-run proposal before copying files. Never overwrite existing originals. Keep source provenance.
PDF text and boardview component/NET indexes are derived data. Do not infer electrical equivalence from matching text alone.
Technical knowledge is authored externally, not inferred by the reader. Board-specific Sequencia_Start.json, Medicoes_Referencia.json and Historico_Reparos.json are portable records. Shared IC diagnostics and architecture templates require explicit board-specific mapping before highlighting any NET. Each step must preserve evidence and distinguish inferred, documented, repair-observed and known-good validated information. Never treat a defective-board observation as a reference value. Missing or mismatched board hashes must prevent automatic geometry mapping.


## V0.5
- Atualização incremental reaproveita SHA-256 somente com tamanho, mtime, ctime, dispositivo e inode iguais; a revalidação completa é explícita. A reconciliação periódica é de metadados (30 minutos). Abrir documento e agir sobre duplicatas sempre verifica o conteúdo novamente.
- Identidade continua exigindo confirmação humana. Duplicatas exatas em outras fontes são sinalizadas, sem impedir uma cópia organizada; duplicatas na pasta de destino não são recopiadas.
- Abrir equipamento lê somente documentos registrados em Identificacao.json e complementos imutáveis do mesmo diretório, por nome e SHA-256. Múltiplas placas ou esquemas requerem seleção; registros técnicos com hash incorreto são ignorados com aviso. JSONs locais reconhecidos: Sequencia_Start, Medicoes_Referencia, Historico_Reparos, Mapeamento, Diagnostico_CI (sufixos opcionais). Conflitos com registros locais existentes não são sobrescritos.
- Quarentena reversível, por operação confirmada, somente de cópias independentes em fontes pessoais. Arquivos JSON, pastas com JSON técnico, fontes de curso/entrada e hardlinks não são movidos. Registro é criado antes da renomeação. A restauração nunca sobrescreve. Quarentena não libera espaço em disco; não há exclusão definitiva automática.

## V0.5.5 — biblioteca opcional
- O leitor permanece funcional sem pasta configurada. A pasta ativa é selecionada pelo técnico; apenas ela participa da pesquisa e da gravação de registros portáteis.
- A catalogação exige confirmação da categoria e do código da placa. Fabricante e revisão ausentes usam rótulos explícitos; modelos comerciais são opcionais e não integram o caminho da pasta. Uma placa pode ter vários modelos compatíveis.
- A organização usa `Categoria/Fabricante/Código da placa/Revisão`, com cópias verificadas por SHA-256. Documentos sem identificação confirmada podem ser catalogados pela janela de importação, inclusive após a varredura.
- `Identificacao.json` e seus complementos preservam a procedência; `Modelos_Compativeis.json` representa a lista atual, incluindo a lista vazia, e alterações mantêm histórico separado. Importações futuras acrescentam modelos confirmados sem restaurar modelos removidos.
- Somente PDF e formatos boardview reconhecidos participam da indexação, importação e análise de duplicados. Arquivos BIOS, ROM, BIN, arquivos compactados e outros materiais ficam intactos e fora do acervo do aplicativo.
- Registros de bancada ficam no perfil local e podem ser espelhados em `Registros_UPStation/<SHA-256>/<tipo>.json` quando houver exatamente uma pasta de equipamento compatível e confirmada. Reconstruir o SQLite não apaga esses registros.

## V0.5.7 — especificação planejada
A entidade principal da pesquisa será a identidade confirmada de placa/revisão, com documentos associados e modelos compatíveis. Normalizar consultas como EDM010 e EDM-010 sem usar essa normalização como prova de identidade. Um resultado por identidade; revisões incompatíveis separadas. Abrir conjunto boardview/PDF principal, oferecer alternativas e lembrar escolha; documento ausente não impede abertura. Associação virtual sem mover originais; preservar hashes e procedência, revisão explícita de ambiguidades, registros técnicos vinculados ao hash correto. Sessão por equipamento, busca incremental/paginada e indexação cancelável em segundo plano. Manter modo avulso. Ver ROADMAP.md e TESTING.md; requisitos ainda não implementados.

### Primeiro lote implementado
Consulta Placas agrupa registros confirmados antes de paginar (30 grupos), usa campos explícitos de identidade; fabricante/revisão desconhecidos ou metadados legados não unem pastas distintas. Busca por código normalizado não é regra de associação. Documentos alternativos são deduplicados na interface pelo hash, originais preservados; preferências de escolha locais. Arquivos e conteúdo preserva pesquisa anterior e catalogação. Leitura por documento verifica manifesto, hash e identidade na abertura, evita carregar alternativa não escolhida; registros técnicos só do boardview verificado. PDF de até 256 MiB pode abrir pelo conjunto. Associação virtual durável de documentos ainda não confirmados e sessão por equipamento permanecem planejadas.
