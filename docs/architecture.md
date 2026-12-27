# Arquitectura e decisões

> **Decisão em vigor · 27-12-2026.** A [ADR 004](#adr-004-map-engine-central-e-interfaces-independentes) está implementada no código. Consultar [os contratos](api.md#contratos-da-fase-4b), [os três Compose](docker.md) e as [releases independentes](../DEVELOPMENT.md#releases-independentes). A publicação das imagens e a instalação no homelab ainda não foram feitas.

## ADR 004. Map Engine central e interfaces independentes

**Decisão aprovada.** Distribuir o Atlas em três imagens Docker com CI, build, versão e release próprios. Manter o repositório `nox-map-engine`. O Codex continua em `nox-wiki-codex` e é um consumidor do serviço, tal como qualquer outra aplicação.

**Motivo.** O Preview anterior dependia do frontend completo do Public e cada aplicação incluía uma cópia do renderer. O Studio passou a rever os dados com o módulo de mapa. O [Dockerfile](../Dockerfile) tem um alvo por componente e o [workflow de release](../.github/workflows/release.yml) publica apenas o componente da tag. A versão do motor pode evoluir mantendo o contrato v1.

| Imagem           | Responsabilidade                                                                                                                         | O que recebe do Engine                                                         |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| **Atlas Studio** | Interface Svelte privada de autoria, ferramentas, histórico, revisão e publicação                                                        | API privada com as operações autorizadas e módulo de mapa para o browser       |
| **Atlas Public** | Interface Svelte de leitura, pesquisa, navegação e apresentação                                                                          | API pública de leitura e módulo de mapa para o browser                         |
| **Map Engine**   | Lógica cartográfica, validação, importação, exportação, revisões, geração de recursos, publicação, permissões e distribuição do renderer | É o único serviço com acesso direto à base SQLite e aos ficheiros persistentes |

```mermaid
flowchart LR
  S[Atlas Studio] -->|autoria e revisão| PR
  P[Atlas Public] -->|leitura| PU
  C[Codex e outras aplicações] -->|leitura| PU
  subgraph E[Map Engine]
    PR[API privada] --> D[Projetos e revisões]
    D -->|publicação explícita| A[Edições ativas]
    PU[API pública] --> A
    M[Módulo de mapa e renderer]
  end
  M -.-> S
  M -.-> P
  M -.-> C
```

### O que corre no browser

O serviço Map Engine fornece duas formas de integração. A API HTTP entrega dados e recebe operações. O módulo JavaScript versionado, também servido pelo Engine, desenha o mapa e expõe comandos e eventos locais. A aplicação escolhe os botões e painéis. Ao clicar em **+**, a câmara muda no browser. O zoom em si dispensa pedidos ao servidor. O carregamento de novos mosaicos pode exigir rede. A geração das imagens de terreno para publicação continua do lado do servidor.

Os clientes carregam uma versão compatível do módulo quando abrem o mapa. Assim, uma correção ao zoom pode chegar aos três consumidores sem recompilar as suas interfaces. Incluir uma cópia do motor ou de OpenLayers no build de cada interface voltaria a obrigar a reconstruí-las para receber essa correção. Os pacotes TypeScript e o modo estático continuam úteis para integrações autónomas.

### Quem pode ver cada edição

1. **Guardar.** O Studio envia a alteração à API privada. O Engine valida a revisão de base e persiste uma nova revisão. SQLite, importações, arquivos e backups ficam em armazenamento persistente gerido pelo Engine. As interfaces não montam esses volumes.
2. **Pré-visualizar.** O Engine gera a edição candidata apenas com a seleção autorizada. O Studio mostra esses dados no seu próprio painel com o módulo de mapa e o resumo das alterações. O Preview confirma o conteúdo a publicar. A apresentação final pertence ao Public. Nenhuma aplicação incorpora o frontend completo de outra.
3. **Publicar.** O Engine confirma que a revisão e a edição de partida ainda são válidas e ativa exatamente a edição revista. A API pública só serve as edições ativas e os seus recursos, mesmo perante pedidos diretos por identificador. Retirar uma edição também retira os respetivos recursos das rotas públicas. As cópias já descarregadas ficam fora desse controlo.
4. **Ler.** Public, Codex e outros clientes públicos só recebem dados aprovados. A API privada e o Studio ficam na rede de confiança. A autorização é aplicada no Engine. Ocultar botões ou confiar na origem declarada pelo cliente seria insuficiente. O acesso privado atual ainda não tem login.

### Interoperabilidade e evolução

**Exemplo.** Uma página de Riverdale no Codex pede a edição pública do mapa, centra o minimapa na entidade e oferece um link para o Atlas. Pode também consumir apenas os dados. No sentido inverso, o Atlas resolve a referência ao artigo pela API do Codex e apresenta um cartão. A expansão é navegação para a outra vista, com regresso à mesma posição. Cada aplicação controla a sua interface. A geografia pertence ao Engine e o texto editorial continua no Codex, alimentado pelo fluxo do Obsidian.

Versionar separadamente a API HTTP, o módulo de browser e o formato dos dados. Uma versão compatível do Engine deve funcionar com os clientes já instalados. Uma alteração incompatível exige uma transição explícita, com tempo para migrar cada consumidor. Distinguir ainda a versão do software, a revisão privada, a edição publicada e o estado de navegação. Ver [política de releases](../DEVELOPMENT.md#releases-independentes).

**Disponibilidade.** Com o Studio parado, o Public continua a ler pelo Engine. Se o Engine estiver indisponível, os clientes podem perder o acesso ao módulo e a novos dados. Se o módulo ou os estilos não carregarem, a interface apresenta uma mensagem e permite repetir o pedido. Um erro público nunca justifica recorrer à API privada.

## Inventário da fase 4B

O [modo de três processos](api.md#modos-de-execução) reproduz a separação da instalação no Yard. Os comandos de compatibilidade continuam disponíveis no build local completo.

### Percurso de uma edição

| Ação                | Como funciona hoje                                                                                                                                                                                                                                                                                                          | Onde deve ficar                                                                                                                                                                                 |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Abrir um projeto    | [Studio](../apps/standalone/src/studio/Studio.svelte) usa o identificador do link ou o último mapa da [biblioteca](../apps/standalone/src/studio/persistence.svelte.ts). O [cliente HTTP](../apps/standalone/src/studio/storage.ts) pede o projeto ao [servidor](../apps/server/http.ts).                                   | O Studio escolhe o mapa e apresenta o estado da gravação. A API privada do Engine devolve o projeto e a revisão.                                                                                |
| Mover um vértice    | [sketch.ts](../apps/standalone/src/studio/sketch.ts) interpreta o gesto. A função `apply` do Studio valida a geometria, prepara terreno e símbolos, cria um mapa em memória e chama `loadMap`.                                                                                                                              | O Studio gere ferramentas, seleção, desfazer e refazer. O módulo do Engine calcula o terreno, transforma coordenadas e desenha no browser.                                                      |
| Guardar a alteração | [store.ts](../apps/server/store.ts) valida o projeto, compara a revisão e escreve em SQLite. A interface mantém o trabalho local se a escrita falhar.                                                                                                                                                                       | O Engine é o único escritor. O Studio só indica que gravou após receber a nova revisão.                                                                                                         |
| Rever uma seleção   | [Publish.svelte](../apps/standalone/src/studio/Publish.svelte) pede a edição ao [publisher](../apps/server/publisher.ts). A [projeção](../apps/server/projection.ts) filtra os dados antes do [desenho](../apps/server/render.ts). O [painel](../apps/standalone/src/studio/ReviewMap.svelte) lê a edição pela API privada. | Só o mapa daquela revisão é montado. O Studio exige o `snapshotId` previsto e confirma com o mesmo `ticket`. Alterar o zoom ou a visibilidade de uma camada nesta vista não modifica a seleção. |
| Publicar ou retirar | [editions.ts](../apps/server/editions.ts) mantém o arquivo privado e substitui o catálogo ativo de forma atómica.                                                                                                                                                                                                           | O Engine conserva este comportamento e verifica a revisão e a publicação anterior. O Public nunca lê o arquivo.                                                                                 |
| Consultar o mapa    | O [Public](../apps/standalone/src/bootstrap.ts) acompanha o catálogo ativo e o [servidor da interface](../apps/standalone/host/main.ts) encaminha as leituras para o Engine.                                                                                                                                                | O Public mantém a navegação, pesquisa, painéis e histórico. A API pública serve os dados ao Public, ao Codex e a outros clientes.                                                               |

### Dependências a separar

| Componente                                                                                                                                                                                                                                                                                   | Responsabilidade                                                                                                                                                                                                                              |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Modelo de autoria](../packages/engine/src/authoring/world.ts), [cartografia](../packages/engine/src/authoring/cartography.ts), terreno e símbolos já pertencem ao Engine. A validação, o servidor, a CLI e o Studio usam as mesmas funções puras.                                           | O código que usa o DOM e os objetos `Blob` permanece em [materials.ts](../apps/standalone/src/studio/materials.ts). A codificação para publicação com Sharp é do servidor.                                                                    |
| O [Studio alojado](../apps/standalone/src/studio/main.ts) obtém a sessão em `/api/v1/private/session`. O HTML indica apenas o modo de execução.                                                                                                                                              | O servidor do Studio distingue o modo alojado do modo portátil. Uma falha de ligação oferece nova tentativa. O editor de ficheiros e o HTML portátil funcionam sem sessão.                                                                    |
| [maps.ts](../apps/server/maps.ts) resolve o catálogo e os recursos de cada edição. [files.ts](../apps/standalone/files.ts) só entrega as interfaces atuais e a configuração do Viewer.                                                                                                       | As portas [pública](../apps/server/public.ts) e [privada](../apps/server/http.ts) usam o mesmo mecanismo de leitura com fontes distintas. O modo Engine não monta os adaptadores das páginas.                                                 |
| [MapCanvas.svelte](../apps/standalone/src/MapCanvas.svelte) usa [o módulo de mapa](../apps/engine/map.ts). O [carregador](../apps/standalone/src/load-module.ts) resolve o JS e o CSS v1 na origem da aplicação. O [módulo de autoria](../apps/engine/authoring.ts) inclui o worker privado. | O [Vite](../apps/standalone/vite.config.ts) impede que OpenLayers ou o motor entrem nos bundles das interfaces. Cada aplicação decide os controlos e gere a montagem, o cancelamento e a destruição de cada instância.                        |
| O [build](../scripts/build.mjs) separa `--engine`, `--studio` e `--public`. Os três alvos do [Dockerfile](../Dockerfile) usam `--services` para compilar apenas o necessário.                                                                                                                | Só a imagem do Engine contém os módulos, as APIs e o acesso aos dados. Cada interface serve os seus recursos e encaminha os pedidos. A [distribuição por componente](../DEVELOPMENT.md#releases-independentes) permite atualizar cada imagem. |

**Exemplo de fronteira.** Ao arrastar um ponto do deserto, o browser pode redesenhar imediatamente. Ao carregar em **Apply**, o Studio envia o projeto e a revisão de partida. O Engine verifica e guarda a alteração. Quem estiver a ler o mapa continua a ver a edição anterior até o autor confirmar a publicação. Esta sequência não requer uma release.

## Implementação atual

### Mudança de modo e recuperação

O [ponto de entrada](../apps/server/main.ts) permite correr as [duas APIs sem interface](api.md#modos-de-execução). O formato do projeto, os IDs, os arquivos de edições e o esquema SQLite permanecem inalterados. Esta alteração não obriga a copiar dados nem a converter mapas.

1. Registar o diretório da biblioteca e o diretório de publicação em uso. Por omissão são `.atlas-data/` e `.atlas-data/published/`. Para um par personalizado, indicar `ATLAS_DATA_DIR` e `ATLAS_PUBLISHED_DIR` explicitamente. O leitor autónomo conhece apenas o segundo.
2. Terminar as gravações e parar os serviços anteriores. Antes de transferir volumes, guardar uma [cópia privada verificável](studio.md#dados-e-cópias-de-segurança) e preservar também o diretório publicado, que contém o catálogo ativo. A cópia da biblioteca, por si só, não fixa qual das edições estava pública.
3. Ao passar para o Engine, apontar o único escritor para os mesmos caminhos. Uma futura troca de imagens deve reutilizar os volumes existentes, sem criar uma biblioteca vazia. Confirmar a última revisão privada e o identificador da edição ativa antes de retomar a escrita.
4. Para voltar ao modo anterior, parar o Engine antes de reabrir o Studio e o leitor sobre os mesmos dados. Se uma versão futura fizer uma migração incompatível, restaurar a cópia e o catálogo correspondente em volumes separados, preservando o original.

### Fronteiras

O core é TypeScript puro, sem runtime DOM ou imports OpenLayers. Os tipos do renderer port referem o container HTML mas a validação, coordenadas e codecs podem ser usados em Node. O engine orquestra dados/estado/eventos. O adapter OpenLayers é responsável por projecção, navegação, rendering e picking. O provider controla transporte. O viewer e os controlos consomem a API pública.

Packages: `core`, `engine`, `renderer-openlayers`, `data-source-static`, `controls`, `cli`. Todos têm exports explícitos. A CLI e Sharp não entram no bundle do browser.

### Aplicações Svelte

O [Viewer](../apps/standalone/src/Viewer.svelte) e o [Studio](../apps/standalone/src/studio/Studio.svelte) usam o mesmo [MapCanvas](../apps/standalone/src/MapCanvas.svelte). Um consumidor pode passar `dataSource`, `mapId` e `initialView` ou `viewState`, e receber `onselect` e `onerror`. Para controlar o carregamento, `onready` recebe a instância, o contentor e um `AbortSignal`. Pode devolver uma função de limpeza. Cada instância gere o seu ciclo de vida. Ao desmontar, o componente sinaliza o cancelamento, liberta os controlos e destrói o motor. O Studio termina também o worker de terreno.

O Public lê o catálogo e restaura a navegação. O Studio usa uma fonte em memória para editar e uma fonte HTTP privada para rever uma edição. As duas interfaces usam [o código comum do mapa](../apps/standalone/src/MapCanvas.svelte) e os seus próprios painéis e estilos. [Os módulos v1](api.md#módulo-de-browser-e-compatibilidade) são servidos pelo Engine. Para os modos estáticos, o build inclui os módulos necessários em `engine/v1/` junto de cada interface. A pasta `public/` só deve conter dados revistos. A [exportação portátil](studio.md) incorpora o motor, o Studio e o projeto escolhido num único HTML.

### Persistência do Studio

O [Studio alojado](../apps/standalone/src/studio/main.ts) obtém a sessão em `GET /api/v1/private/session`. O HTML indica o modo de execução. A versão estática e o ficheiro portátil continuam autónomos. O servidor usa o mesmo [conversor v1](../packages/engine/src/authoring/world.ts) do editor e da CLI GIS. A grelha editável usa km a partir do canto superior esquerdo. A representação persistida usa metros a partir do canto inferior esquerdo.

O [armazenamento](../apps/server/store.ts) usa SQLite com chaves externas, WAL e migrações por `user_version`. Um mundo agrupa mapas com UUID estável. Cada mapa referencia uma revisão corrente. Cada revisão contém o projecto v1 completo, incluindo as notas privadas, a data e uma possível versão de origem. O formato integral preserva a ordem e permite recuperar a geometria sem reproduzir operações de edição. O consumo de disco aumenta com cada alteração. A retenção é integral nesta fase.

Cada escrita valida o projecto e usa `BEGIN IMMEDIATE` para comparar a revisão de base, inserir a nova versão e avançar a referência corrente numa transacção. Um conflito devolve HTTP 409. A recuperação de uma versão anterior acrescenta uma revisão e limpa o histórico de desfazer da interface. O [backup](../apps/server/backup.ts) bloqueia temporariamente o escritor durante a cópia dos ficheiros e usa `VACUUM INTO` sobre outra ligação. Verifica a integridade, chaves externas, projectos e manifesto dos ficheiros. Ver [operação e API](studio.md).

### Publicação de uma revisão

A [projecção](../apps/server/projection.ts) recebe uma revisão privada e uma lista explícita de identificadores, tipos, nomes públicos e descrições para leitores. Confere a correspondência com os elementos dessa revisão. Reconstrói as formas autorizadas e gera identificadores públicos estáveis e opacos. A geometria dos rios é subdividida antes de trocar os identificadores para conservar o mesmo percurso. As notas, os nomes privados não seleccionados, as ligações e os ficheiros importados ficam fora desta projecção.

O [processo de desenho](../apps/server/render.ts) recebe exclusivamente o mapa filtrado e usa a mesma cartografia do Studio. O cálculo pesado corre numa thread separada. O Sharp codifica o terreno, a miniatura e opcionalmente a altitude em WebP. As imagens dos símbolos são os SVG incorporados dos tipos seleccionados. O manifesto e a lista de entidades passam pelo validador do motor e pela conferência das referências. A pesquisa é calculada no Viewer sobre as entidades recebidas.

O [serviço privado](../apps/server/publisher.ts) guarda temporariamente os bytes em memória. A API v1 serve os recursos candidatos apenas com sessão. O [Preview do Studio](../apps/standalone/src/studio/ReviewMap.svelte) usa o módulo de mapa do Engine com uma fonte privada. Só permite confirmar a publicação depois de carregar o mapa com o `snapshotId` esperado e devolver o mesmo `ticket`. A API compara a revisão e a edição activa antes e depois do desenho e na confirmação. Um pedido obsoleto é rejeitado. Uma reversão usa os bytes arquivados, mesmo que o algoritmo de desenho tenha mudado.

A [activação](../apps/server/editions.ts) serializa escritas através do bloqueio SQLite, guarda o arquivo privado em `assets/editions/`, verifica uma cópia dos ficheiros públicos e troca `maps/catalog.json` por renomeação atómica no mesmo sistema de ficheiros. O catálogo é a autoridade sobre as edições activas. O serviço de leitura ignora pastas ausentes do catálogo, mesmo durante uma preparação ou se uma interrupção impedir a sua limpeza. Depois da troca, o Engine remove os ficheiros públicos substituídos. O arquivo privado permanece disponível para reversão e backup.

O [servidor do Public](../apps/standalone/host/main.ts) entrega a interface e encaminha os pedidos públicos para o Engine, que lê as edições ativas em `published/`. Apenas o Engine monta esse volume. O [leitor de compatibilidade](../apps/reader/main.ts) ainda permite servir os ficheiros diretamente com `npm run atlas:serve`. As respostas pedem `no-store`. Com ligação, o browser volta a consultar o catálogo quando recupera visibilidade e a cada 15 segundos. Ao mudar a edição, remonta o Viewer e preserva a vista de mapas que se mantiveram inalterados. Uma cópia anteriormente descarregada pelo leitor não pode ser revogada. Ver [operação](studio.md#publicar-uma-edição).

## ADR 001 — Rendering

OpenLayers foi escolhido por combinar projecções locais, tiles raster e cartografia geográfica. DOM/SVG seria inadequado como representação individual de milhares de entidades. Canvas/PixiJS próprios exigiriam construir gestão de tiles, cartografia, labels e picking. OpenSeadragon cobre imagens, mas não resolve sozinho o conjunto de entidades/cartografia. MapLibre tem foco geográfico. O produto define a sua API e mantém um renderer port substituível; a troca de renderer exige implementar os mesmos comportamentos, não apenas trocar um import.

O canvas combina tiles raster, pontos e legendas em VectorLayer, linhas e polígonos em VectorImageLayer e destaques separados. Clusters preservam membros durante interacção/animação e recalculam no repouso. Isto reduz o trabalho de zoom contínuo, com a contrapartida de distância temporariamente variável durante o gesto. A distância em repouso usa 40 px CSS por defeito quando configurada no layer.

O [fluxo QGIS](qgis.md) produz um catálogo estático durante a preparação do mapa. A CLI usa SQLite em modo de leitura para obter as geometrias do GeoPackage e o leitor WKB do OpenLayers para as descodificar. O browser carrega os mesmos ficheiros que qualquer mapa local. A régua desenha apenas o esboço temporário em SVG no viewer.

## ADR 002 — Coordenadas

Locais: x-direita, y-baixo; renderer usa `[x,-y]`. Um raster define origem, dimensão em pixels e escala uniforme em unidades/pixel. Zoom local zero significa uma unidade/pixel CSS. Geográfico: API WGS84 `[longitude,latitude]`, renderer Web Mercator. Não há geometrias que atravessem o antimeridiano; latitudes acima de ±85.0511287798066 não são aceites.

Pixels CSS são a fronteira pública. DPR apenas dimensiona o canvas e é limitado a 2 por defeito. A câmara não depende do nível da pirâmide.

## ADR 003 — Dados e versões

Map ID identifica o mapa. Snapshot ID identifica uma publicação imutável. Schema version identifica o formato. ViewState contém navegação. Os providers devolvem o ID concreto do estado corrente e rejeitam versões explicitamente inexistentes. Alterações locais não criam snapshots e desaparecem no reload.

O provider estático lê catálogo/manifest/entidades e resolve assets relativos ao manifest. Outros providers podem mapear referências opacas, URLs assinadas ou blobs. NoX Sync é uma integração futura. Todos os pedidos admitem cancelamento; falhas não activam loops automáticos de autenticação.

## Lifecycle e consistência

Um carregamento novo aborta o anterior. O snapshot é validado e o renderer prepara layers antes de substituir a vista actual. Só a geração mais recente pode activar o resultado. O mapa abre sem esperar todos os tiles; falhas de assets são recuperáveis. Recursos/listeners/observers são próprios de cada instância.

Entidades e estilos são copiados/validados na fronteira. Updates são validados por inteiro antes de aplicar. Os sources vectoriais mantêm índices espaciais. As mutações do renderer são agrupadas por source. A biblioteca de browser não faz streaming espacial. A API privada do Engine gere a persistência de projetos. O comando de compatibilidade do Studio ainda serve essa API no mesmo processo.

## Extensões futuras

Novos providers não alteram o renderer; novas fontes exigem novos adapters de source e extensão versionada do modelo; novos renderers implementam o port. Streaming espacial exigirá um contrato adicional, mantendo o provider de snapshots. Estados históricos podem usar IDs estáveis de entidades e snapshot IDs sem misturar navegação, timelines ou regras do domínio no core.
