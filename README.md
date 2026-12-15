# UPStation BoardView Studio

Leitor de boardview web local, em português. Versão experimental 0.2.

## Uso

Abra o site do GitHub Pages, carregue um arquivo compatível e pesquise por NET, referência ou referência.pino. Para XZZPCB, a vista integral mantém o arranjo exportado; TOP/BOTTOM são inferidos somente quando as camadas externas 1 e 16 estão em regiões separadas. Nos demais formatos, as faces vêm do leitor do arquivo; TOP é a vista inicial quando disponível. Confira a orientação usando um componente conhecido antes de medir. Os números das camadas são IDs do arquivo, não uma afirmação da pilha física.

- Zoom com scroll, mover arrastando, girar e espelhar pela barra.
- Clique em pad/via para selecionar; clique em trilha para selecionar NET; a lista de pads permite localizar pontos alternativos.
- Registre tipo, valor, unidade, condição e observação. A sessão fica no navegador, vinculada ao SHA-256 do arquivo.
- Copie o contexto para ChatGPT ou exporte JSON. O modelo pode responder com um roteiro no formato abaixo. Importe o JSON para destacar os pontos solicitados.
- Não há IA/API embutida nem envio de arquivos: tudo é processado localmente. A transferência ao ChatGPT é explícita pelo usuário. Não há servidor MCP nesta versão.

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

Sirva a pasta por HTTP local (ex.: `python -m http.server 8000`) ou HTTPS Pages. Não requer dependências externas. Canvas 2D, Web Worker para parsing, armazenamento local. Não abra diretamente via file://, pois o browser pode bloquear módulos/workers.

```sh
node tests/parser.test.mjs
node tests/formats.test.mjs
node tests/parser.test.mjs /caminho/privado/placa.pcb
```

O teste opcional lê a placa apenas localmente. Veja THIRD_PARTY.md para créditos e licenças.

Para um teste visual sem arquivo privado, adicione `?demo=1` ao endereço. A placa sintética contém um pad R1.1, uma via e duas trilhas; nenhuma medição real.
