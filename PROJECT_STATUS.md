# Estado do projeto — 17/12/2026
Branch de trabalho: develop-v0.5. Próximo ciclo: v0.5.7.
Última compilação validada v0.5.6: https://github.com/lucasmelo735-lgtm/upstation-boardview-studio/actions/runs/50159357731 — 50 testes de lógica, 15 de interface e teste do pacote Windows aprovados. Executável portátil x64 sem assinatura digital; pacote web e SHA-256 gerados. Não confundir artefato com publicação pública.
Após essa compilação, commit f66947e1831adbed8d7921bf30dc23f859c1d789 compactou o CSS do leitor PDF; ainda não validado visualmente nem recompilado.
Recursos existentes: Electron offline, SQLite, parsers boardview, PDF.js, abas de placas, janela PDF independente, busca integrada, medições e referências, roteiros, casos de reparo/OS, antes/depois, laudos, favoritos, notas, anexos, backup e recuperação local.
Pendências: validação prática com arquivos reais, interface lateral extensa, biblioteca ainda centrada em documentos, 12 alertas moderados de dependências de compilação na última auditoria relatada. Revalidar dependências e estado real do HEAD antes de alterar.
Decisão do proprietário: foco em fluidez, estabilidade e integração dos documentos; sem instrumentos de bancada e sem nova integração/exportação específica para ChatGPT. Preservar JSON técnico existente.
Leia AGENTS.md, LIBRARY_SPEC.md, ROADMAP.md, TESTING.md e CHANGELOG.md. Estes arquivos registram decisões, não comprovam implementação da v0.5.7.
