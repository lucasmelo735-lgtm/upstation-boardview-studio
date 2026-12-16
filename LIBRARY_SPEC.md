# UPStation local library v0.4
Original sources are read-only. Never upload private files or move/delete originals automatically.
Each source has a stable id, absolute local path and type (course, personal, incoming).
Catalog entries contain path, source, name, kind, size, mtimeMs, sha256 and change. Binary files are candidates, not confirmed BIOS.
Use SQLite as a rebuildable index, not the authoritative store of technician knowledge.
Store confirmed board identity (manufacturer, model, boardCode, revision), source hashes and evidence in a separate board folder under the user-selected UPStation library.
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
