# Créditos

- OpenBoardView, Chloridite e contribuidores — licença MIT. O leitor XZZ foi adaptado para JavaScript a partir de [XZZPCBFile.cpp](https://github.com/OpenBoardView/OpenBoardView/blob/master/src/openboardview/FileFormats/XZZPCBFile.cpp), com geometria de cobre, vias e validação próprias. Ver LICENSE-OpenBoardView.
- Daniel Huertas Gonzalez — [DES](https://github.com/dhuertas/DES), MIT; tabelas FIPS 46-3 utilizadas na implementação JS. Ver LICENSE-DES.
- [BoardRipper — referências do formato XZZ](https://github.com/AlexeyInwerp/BoardRipper/blob/main/docs/formats/XZZ_FORMAT.md): documentação pública de campos e semântica de geometria consultada; não incorporamos código-fonte AGPL do BoardRipper.
- Créditos originais de engenharia reversa: @huertas, @inflex, @MuertoGB e contribuidores OpenBoardView.

- [BoardLoupe](https://github.com/Hands-On-Security/BoardLoupe), Hands-On Security, MIT — parsers BRD, BRD2, BV, BVR, CAD Panel, GenCAD, BDV, FZ/CAE, TVW, Allegro e TopTest, leitura de bytes/texto/MDB e modelo normalizado. Revisão b8240c94d3507868d48398882c46fd6514d3324b; código TypeScript convertido em JS, imports ajustados para módulos web, adaptador UPStation independente. Licenças: vendor/boardloupe/LICENSE e LICENSE-OpenBoardView (port original).
- [fflate](https://github.com/101arrowz/fflate) v0.8.2, Arjun Barrett, MIT — descompressão local FZ. Versão browser, convertida de TS em JS. Ver vendor/boardloupe/LICENSE-fflate.

Os avisos de terceiros permanecem com o código. Esta versão não inclui arquivos de placa de terceiros.

## Optional desktop archive decoder (v0.5.7 development)
7-Zip (https://www.7-zip.org/, https://github.com/ip7z/7zip/releases/tag/26.06): optional external application installed independently by the user, version 26.06 or newer. No executable, source or library from 7-Zip is bundled in Studio. Upstream licensing applies to the external installation. Test-only CI downloads the pinned official installer and verifies its upstream SHA-256.

PDF.js 4.10.38 (Apache-2.0): preparação local em `scripts/vendor-pdf.mjs` aplica uma correção pontual ao leitor: captura documento e geração de extração para não acessar documento nulo nem publicar resultados obsoletos ao trocar de aba. A transformação verifica o código upstream fixado; atualização de versão exige revisar a correção. Licença original preservada junto aos ativos.

## Biblioteca gráfica v0.5.14
- Logos monocromáticos: [Simple Icons 11.15.0](https://github.com/simple-icons/simple-icons/tree/11.15.0), CC0-1.0, adaptados para uma cor. Marcas pertencem aos respectivos proprietários e são empregadas exclusivamente como identificação visual, sem afiliação.
- Fotografias Creative Commons ou domínio público obtidas no Wikimedia Commons, redimensionadas para WebP. Autor, origem, licença, link da licença e transformação de cada imagem constam em `assets/library/credits.json` (também disponíveis em Gerenciar acervo → Créditos das imagens e em `library-graphics.js`). Cada imagem derivada mantém sua licença original. Modelos sem fotografia disponível usam ícone genérico local.
