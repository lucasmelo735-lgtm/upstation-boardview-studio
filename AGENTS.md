# UPStation BoardView Studio
Development branch: develop-v0.5. Preserve develop-v0.4 as the tested baseline. Preserve main and public Pages.
Run npm install, npm run prepare:pdf, npm test. Verify Windows build and UI before release.
Read LIBRARY_SPEC.md before catalog work. Never commit user documents, BIOS, local paths, indexes or measurement records. Use synthetic fixtures.
Keep original board references and NET names; aliases are overlays bound to SHA-256. Do not infer voltage, pin function or electrical connectivity without evidence.
For local catalog tasks, start read-only, report uncertainty and duplicates, ask approval before copying or reorganizing originals.
v0.4 includes desktop, PDF, boardview, local library and diagnostics. Technical knowledge is external JSON: board-specific start sequences, reference measurements, repair history and shared IC diagnostics. Preserve evidence, per-step validation status and board hashes. ChatGPT/Codex author knowledge; the reader does not infer electrical facts. Instrument integration is out of scope. OCR and PDF-to-boardview conversion are separate external projects. Publish web and Windows together only after tests; preserve main until validation.

V0.5 scope: offline assisted batch import, identity candidates, explicit confirmation, copy-only organized folders, document associations and automatic loading of verified JSON records. Never infer identity solely from filenames; ambiguous cases require review. No publication until tested.

## V0.5.7 — regras vigentes
Leia PROJECT_STATUS.md, ROADMAP.md, CHANGELOG.md e TESTING.md antes de continuar. Priorize biblioteca por identidade de placa, interface compacta e estabilidade. Sem instrumentos de bancada, nova integração ou exportação específica para ChatGPT; preserve JSON técnico. Não compile ou publique sem autorização específica. Atualize documentação com cada etapa validada. Preserve código existente e dados locais.
