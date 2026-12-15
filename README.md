# UPStation BoardView Studio

Leitor de boardview web local, em português. Versão experimental 0.1.

## Uso

Abra o site do GitHub Pages, carregue um arquivo XZZPCB V1.0 (.pcb) e pesquise por NET, referência ou referência.pino. A vista integral mantém o arranjo exportado. TOP/BOTTOM são inferidos somente quando as camadas externas 1 e 16 estão em regiões separadas; confira a orientação usando um componente conhecido antes de medir. Os números das camadas são IDs do arquivo, não uma afirmação da pilha física.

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

XZZPCB V1.0 com blocos de componentes DES e geometria de cobre. Suporte inicial, não universal: outros formatos são recusados. Arcos são aproximados por segmentos; preenchimentos, valores de componentes, renomeações do tail, pilha física e variantes com múltiplas placas não foram implementados/validados. IDs físicos de faces não estão explicitamente codificados; a vista integral é a referência segura. Nenhum arquivo de fabricante ou histórico privado é distribuído.

## Desenvolvimento

Sirva a pasta por HTTP local (ex.: `python -m http.server 8000`) ou HTTPS Pages. Não requer dependências externas. Canvas 2D, Web Worker para parsing, armazenamento local. Não abra diretamente via file://, pois o browser pode bloquear módulos/workers.

```sh
node tests/parser.test.mjs
node tests/parser.test.mjs /caminho/privado/placa.pcb
```

O teste opcional lê a placa apenas localmente. Veja THIRD_PARTY.md para créditos e licenças.

Para um teste visual sem arquivo privado, adicione `?demo=1` ao endereço. A placa sintética contém um pad R1.1, uma via e duas trilhas; nenhuma medição real.
