# Roadmap v0.5.7
Objetivo: software maduro e fluido na bancada, não aumentar quantidade de funções.
## P0 — Biblioteca centrada na placa
- Pesquisa EDM010, EDM-010 e variações retorna um item por identidade confirmada de placa/revisão, não por arquivo. Modelos comerciais são aliases de busca. Revisões incompatíveis permanecem distintas.
- Abrir equipamento carrega boardview e esquema principal juntos, com documentos alternativos acessíveis sem poluir resultados. Se ambíguo, pedir escolha e lembrar preferência; se faltar documento, abrir o disponível com aviso.
- Associação virtual SQLite, sem obrigar reorganização física. Preservar originais, procedência, hashes, registros JSON e identidade confirmada; nunca agrupar automaticamente apenas por nome. Candidatos incertos em revisão separada.
- Busca rápida incremental, resultados paginados, cancelamento de buscas antigas, indexação em segundo plano, atualização somente de alterados; medir desempenho com acervo sintético grande.
- Sessão por equipamento: restaurar placa, PDF, página, zoom, posição, seleção e registros; fechar conjunto sem perder dados. Manter modo avulso sem biblioteca.
## P0 — Interface
- Cabeçalho fixo compacto com componente, pad, NET e face. Abas Pads, NETs, Medições, Diagnóstico, Reparos e Notas; rolagem independente, painel redimensionável/recolhível, preservar estado. Pads por padrão; lista filtrável e clicável. Manter histórico na aba pertinente.
- Compactar barras do PDF integrado e independente; validar correção CSS existente em diferentes larguras. Priorizar área útil. Preservar todas as funções úteis, eliminar controles redundantes.
## P1 — Integração e diagnóstico
- Seleção bidirecional PDF/boardview por correspondência verificável, com sincronização opcional, prevenção de loops e suporte à janela independente. Resultados ambíguos exigem escolha.
- Navegação entre NETs por passivos identificados (resistores, bobinas, fusíveis, jumpers); mostrar componente intermediário e NET distinta, sem inferir continuidade ou função elétrica.
- Tabela de medições compacta: referência, antes/depois, condição, unidade, origem; filtros e comparação somente compatível. Simplificar roteiros e casos sem perda de dados.
## P1 — Arquivos compactados e visualização (autorizado pelo proprietário)
- RAR/RAR5 e 7Z: abertura por arrastar e soltar, seleção de documentos internos, extração temporária sob demanda, funcionamento web/Windows offline; avaliar licença e compatibilidade, limites de expansão, cancelamento, integridade e senhas sem persistir credenciais. Preservar originais. Indexação de arquivos internos em segunda etapa, sem extração permanente.
- Trilhas internas: revisar fatores de opacidade acumulados, permitir opacidade efetiva de 100% em visualização normal, preservar destaque de seleção e filtros; cores por camada, espessura exclusivamente visual, restaurar padrão e persistir preferências. Não inventar camadas ou alterar geometria elétrica.
- Testar arquivos sintéticos RAR/RAR5/7Z, arquivos inválidos e limites, regressão ZIP, contraste e persistência de cores, desempenho e seleção.
## P2 — Qualidade
- Medir tempo de abertura, busca, memória e fluidez; otimizar renderização/caches antes de decidir WebGL. Camadas e cobre somente quando presentes no arquivo.
- Avaliar OpenBoardData apenas após prioridades anteriores, com licença, procedência e compatibilidade verificadas. Extração PDF nativa permanece pendência.
- Sem integração com instrumentos, ChatGPT/API ou exportação específica para ChatGPT. Não remover JSON técnico.
## Futuro — v0.6 (proposta)
- Fotografia de placa como fundo opcional, calibração por face e renderização em regiões; não implementar neste ciclo.
## Entrega
Implementar incrementalmente, revisar regressões e documentar. Não compilar nem publicar nova versão sem autorização específica. Preservar main, Pages e baseline anterior.
