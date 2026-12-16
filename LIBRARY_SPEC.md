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
