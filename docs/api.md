# API e providers

O [Engine central](architecture.md#adr-004-map-engine-central-e-interfaces-independentes) expõe duas APIs HTTP v1. A [API TypeScript](#engine) controla o mapa no browser. O comando de compatibilidade `studio:serve` também aceita o prefixo da API anterior.

| Necessidade                                                            | Interface                                                        |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Alterar o zoom, mostrar uma camada ou reagir à seleção                 | Comandos e eventos locais do módulo de mapa                      |
| Consultar um mapa publicado a partir do Public, Codex ou outro cliente | API HTTP pública do Engine, limitada às edições ativas           |
| Guardar uma revisão, pré-visualizar uma seleção ou publicar            | API HTTP privada do Engine, com sessão e acesso de rede restrito |

## Contratos da fase 4B

**Estado em 27-12-2026.** As duas interfaces alojadas usam as APIs e os módulos v1 do Engine. A [configuração do Yard](docker.md) separa os três serviços. Os comandos de compatibilidade locais mantêm os mesmos contratos.

### Modos de execução

Depois de compilar a versão atual com `npm run build`, escolher um dos dois modos. Os comandos usam o mesmo armazenamento e as mesmas portas por omissão.

| Modo                                           | Porta privada 4175                               | Porta pública 4176                     |
| ---------------------------------------------- | ------------------------------------------------ | -------------------------------------- |
| `npm run engine:serve`                         | `/api/v1/private` e módulos de leitura e autoria | `/api/v1/public` e módulo de leitura   |
| `npm run studio:serve` e `npm run atlas:serve` | Studio com os mesmos recursos privados           | Public com os mesmos recursos públicos |

No modo Engine, um processo serve as duas APIs em portas distintas. Cada porta tem `GET /healthz` na raiz. A página inicial devolve 404 por desenho. O servidor público desconhece a sessão e a biblioteca privada. Só o privado abre SQLite. Não arrancar o Studio como segundo escritor sobre a mesma biblioteca. Ver [mudança de modo e recuperação](architecture.md#mudança-de-modo-e-recuperação).

Para usar as três aplicações separadamente, manter `engine:serve` em execução e iniciar `npm run studio:ui` (4275) e `npm run public:ui` (4276). Cada [servidor de interface](../apps/standalone/host/main.ts) usa `ATLAS_UI_PORT` e um destino HTTP fixo em `ATLAS_ENGINE_URL`. No Studio o destino local é `http://127.0.0.1:4175`. No Public é `http://127.0.0.1:4176`. A interface serve o HTML e encaminha apenas as rotas do seu contrato. O Public retira o prefixo de `ATLAS_BASE_PATH` antes de encaminhar os pedidos. No Yard o Engine recebe as rotas na raiz.

As portas das APIs são configuráveis por `ATLAS_STUDIO_PORT` e `ATLAS_VIEWER_PORT`. Por omissão o npm usa `ATLAS_BIND_HOST=127.0.0.1`. No Docker, `ATLAS_PRIVATE_HOST` e `ATLAS_PUBLIC_HOST` associam cada porta ao nome próprio da respetiva rede. Ao publicar o Studio por outro endereço, configurar a origem no Engine. A API privada está sempre na raiz da sua porta.

| Consumidor                      | Entrada                                             | Dados e recursos                                                |
| ------------------------------- | --------------------------------------------------- | --------------------------------------------------------------- |
| Studio alojado                  | `GET /api/v1/private/session`                       | Usar o token em cada operação na API privada v1.                |
| Preview do Studio               | `/api/v1/private/reviews/:ticket/maps/catalog.json` | Uma edição, com a mesma sessão em cada pedido.                  |
| Public, Codex e outros leitores | `/api/v1/public/maps/catalog.json`                  | Só edições ativas e recursos relativos ao catálogo.             |
| Aplicação com mapa interativo   | `/engine/v1/map.js` e `/engine/v1/map.css`          | O cliente escolhe o contentor, a fonte de dados e os controlos. |

Para as interfaces alojadas, encaminhar os pedidos pela mesma origem preserva o modelo atual do browser. O endereço interno do contentor Docker não é um endereço para o leitor. O encaminhamento público só deve alcançar operações públicas e recursos do módulo.

### API privada v1

As rotas abaixo são relativas a `/api/v1/private`. Os nomes dos resultados correspondem aos [tipos atuais](../apps/studio-api.ts). O identificador `:id` é o UUID privado do mapa. O Engine valida cada pedido, incluindo os que não passam pela interface.

| Operação                  | Dados enviados                                             | Resultado esperado                                                                                |
| ------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `GET /session`            | Contexto de acesso privado                                 | 200 com o token para `X-Atlas-Session`. Substitui a leitura da etiqueta HTML.                     |
| `GET /library`            | —                                                          | 200 · `Catalog` com mundos e mapas ordenados pela gravação mais recente                           |
| `POST /worlds`            | `name`                                                     | 201 · `AtlasWorld`                                                                                |
| `POST /maps`              | `project` e, opcionalmente, `worldId`                      | 201 · `MapInfo` na revisão 1. Sem mundo indicado cria um.                                         |
| `GET /maps/:id`           | —                                                          | 200 · `SavedMap` com projeto privado completo e revisão                                           |
| `PUT /maps/:id`           | `base` e `project`                                         | 200 · `MapInfo` da nova revisão                                                                   |
| `GET /maps/:id/history`   | —                                                          | 200 · lista de `Revision` por ordem decrescente                                                   |
| `POST /maps/:id/restore`  | `base` e `revision` anterior                               | 200 · `SavedMap` com uma nova revisão e histórico preservado                                      |
| `GET /maps/:id/editions`  | —                                                          | 200 · `PublishingState` com edição ativa, seleção e arquivo                                       |
| `POST /maps/:id/preview`  | `base`, `previous` e apenas um de `selection` ou `restore` | 201 · `Review` com ticket, edição e diferenças                                                    |
| `POST /maps/:id/publish`  | `ticket`                                                   | 200 · `ok` verdadeiro. Ativa os ficheiros revistos.                                               |
| `POST /maps/:id/withdraw` | `base` e `previous`                                        | 200 · `ok` verdadeiro. Retira a edição e invalida as revisões de publicação pendentes desse mapa. |

**Sessão e escrita.** O token atual protege pedidos do browser e não identifica o autor. Pedir `GET /api/v1/private/session` sem token e enviar o valor de `token` no cabeçalho `X-Atlas-Session` de cada pedido seguinte, incluindo imagens privadas. Um reinício invalida o token. Não existe login de utilizador nesta fase. Definir o controlo de acesso antes de disponibilizar o serviço fora da rede de confiança. Conservar a validação de origem nas escritas, JSON e o limite atual de 8 MiB por projeto. Ao perder a sessão, preservar o trabalho. Se o resultado de uma escrita for incerto, consultar a revisão antes de repetir.

**Revisão e publicação.** `base` identifica a revisão privada aberta pelo autor. `previous` identifica a edição pública que estava ativa ou vale `null` se não havia nenhuma. O Engine verifica os dois valores antes e depois do desenho e ao confirmar a publicação. Restaurar uma revisão altera o rascunho. Rever uma edição arquivada usa os ficheiros guardados dessa edição e exige confirmação para os voltar a publicar.

**Dados do Preview v1.** O Studio pede o catálogo de uma única edição em `GET /reviews/:ticket/maps/catalog.json` e os recursos em `GET /reviews/:ticket/maps/:snapshotId/:ficheiro`, sempre dentro da API privada. A sessão privada é exigida em cada leitura. O ticket temporário fica fora dos links de partilha. O [provider HTTP](../packages/data-source-static/src/index.ts) já aceita uma função de pedido que permite enviar o cabeçalho de sessão. O [painel do Studio](../apps/standalone/src/studio/ReviewMap.svelte) só permite confirmar depois de carregar o `snapshotId` da resposta `Review`. Hoje o serviço guarda até quatro candidatos em memória durante 20 minutos. Um reinício, expiração ou substituição pode exigir novo Preview.

**Falhas a distinguir.** Preservar os códigos já utilizados pelo [servidor](../apps/server/http.ts) e pelo [gestor de publicação](../apps/server/publisher.ts). A interface decide como reagir pelo estado HTTP, sem interpretar o texto da mensagem.

| Estado               | Ação do Studio                                                                                                     |
| -------------------- | ------------------------------------------------------------------------------------------------------------------ |
| 400, 413, 415 ou 422 | Corrigir o pedido, tamanho, formato ou conteúdo inválido. Manter a cópia local.                                    |
| 403                  | Verificar origem e sessão. Uma recusa persistente interrompe a operação.                                           |
| 404                  | Atualizar a biblioteca ou a lista de edições.                                                                      |
| 409                  | Rever a nova revisão ou publicação antes de prosseguir. Evitar sobrescrever trabalho e permitir guardar uma cópia. |
| 410                  | Gerar novo Preview.                                                                                                |
| 429                  | Aguardar o desenho em curso antes de voltar a pedir uma pré-visualização.                                          |

### API pública v1

Manter o contrato do [catálogo estático](data-format.md) sob `/api/v1/public`. Admitir apenas `GET` e `HEAD`. Um cliente que só precisa dos dados pode dispensar o renderer.

| Recurso                           | Conteúdo permitido                                                                                                                                                       |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `/maps/catalog.json`              | Lista de mapas ativos, com `mapId`, título, miniatura, `currentSnapshotId` e ligação ao manifesto da edição ativa. Uma biblioteca pública vazia devolve uma lista vazia. |
| `/maps/:snapshotId/map.json`      | Manifesto da edição, camadas e referências relativas                                                                                                                     |
| `/maps/:snapshotId/entities.json` | Apenas entidades e campos aprovados para leitura                                                                                                                         |
| `/maps/:snapshotId/:ficheiro`     | Recursos previstos no [conjunto permitido](../apps/server/maps.ts) e presentes nessa edição, como terreno, altitude opcional, miniatura e símbolos                       |

Verificar o catálogo ativo em **cada** pedido, incluindo imagens e links diretos. Um recurso privado, retirado, substituído ou inexistente devolve 404. Métodos de escrita devolvem 405. Preservar `no-store` para o conteúdo das edições. Se a edição mudar durante o carregamento, reler o catálogo e carregar uma edição coerente. Nunca completar um mapa com ficheiros de duas edições ou tentar a API privada.

**Exemplo para o Codex.** Guardar a associação pelo par público `mapId` e `entityId`. Resolver o manifesto através do catálogo e procurar a entidade nos dados aprovados. Se desaparecer, omitir o minimapa desse local. Um link com `snapshotId` explícito só abre a edição pedida enquanto estiver disponível. O nome da página e os identificadores privados do Studio não são chaves públicas.

### Módulo de browser e compatibilidade

O [servidor de módulos](../apps/server/browser.ts) atende `GET` e `HEAD` na mesma origem da aplicação. No lado público, o valor de `ATLAS_BASE_PATH` aplica-se também ao módulo. Por exemplo, com a aplicação em `/livro/`, o motor está em `/livro/engine/v1/map.js`.

| Recurso                                       | Onde está disponível | Contrato                                                                                                                       |
| --------------------------------------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| [`map.js`](../apps/engine/map.ts)             | Ambas as portas      | Módulo ES com `version === 1`, `createMapEngine`, fontes de dados, controlos, coordenadas, medição e links. Inclui o renderer. |
| `map.css`                                     | Ambas as portas      | Estilos do mapa e dos controlos, carregados antes dos estilos da aplicação.                                                    |
| [`authoring.js`](../apps/engine/authoring.ts) | Só na porta privada  | Módulo ES v1 com ferramentas de autoria, símbolos, cartografia e worker de terreno incorporado.                                |

O [carregador](../apps/standalone/src/load-module.ts) verifica a versão e os nomes que o cliente usa. Se faltar o módulo, o CSS ou uma operação necessária, mostra uma mensagem e permite repetir o carregamento. [MapCanvas](../apps/standalone/src/MapCanvas.svelte) cria e destrói a instância. Zoom, seleção e visibilidade das camadas usam [comandos e eventos locais](#engine). O mapa pode pedir novos recursos durante a navegação.

Para montar um mapa fora do Atlas, carregar o CSS e passar um elemento com dimensões e o identificador do mapa público. Este exemplo usa a mesma origem e o mesmo prefixo do Engine.

```js
import { version, createMapEngine, StaticHttpDataSource } from "./engine/v1/map.js";

export async function openMap(container, mapId) {
  if (version !== 1) throw new Error("Expected Map Engine v1");
  const dataSource = new StaticHttpDataSource({
    catalogUrl: new URL("./api/v1/public/maps/catalog.json", document.baseURI).href,
  });
  const map = createMapEngine({ container, dataSource });
  try {
    await map.loadMap(mapId);
    return map;
  } catch (error) {
    map.destroy();
    throw error;
  }
}
```

O cliente chama `map.destroy()` quando retirar o mapa da página. Em desenvolvimento e no HTML portátil, o Vite usa as mesmas entradas locais. Os modos estáticos de pré-visualização recebem os módulos em `engine/v1/` dentro de cada distribuição.

| Versão ou identidade             | Regra de compatibilidade                                                                                                                                                                                             |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| API HTTP e módulo de browser     | Evoluem separadamente. Preservar operações, eventos e significados existentes dentro da versão principal. Publicar uma nova versão principal em paralelo se uma mudança quebrar clientes instalados.                 |
| Formatos de dados                | Preservar `atlas.version = 1` para projetos, `schemaVersion = 1` para mapas e `version = 1` para links. Verificar os validadores antes de acrescentar campos. Um leitor estrito pode rejeitar até um campo opcional. |
| Revisão privada e edição pública | O número de revisão pertence ao projeto. O `snapshotId` identifica uma edição imutável. Nenhum deles define a versão da API ou da imagem.                                                                            |
| SQLite e releases                | O Engine gere as migrações da base. A versão do esquema SQLite é interna. Cada imagem tem o seu ciclo de release.                                                                                                    |

**Compatibilidade.** O antigo `studio:serve` mantém `/api/studio`. O leitor mantém `/maps/` para links existentes. O Preview antigo em `/review/:ticket/` foi retirado. Usar as rotas v1 em todas as integrações novas. A imagem do Engine distribui os módulos aos dois clientes.

## Engine

`createMapEngine({ container, dataSource, gestures?, profile?, maxPixelRatio?, renderer?, style? })` cria uma instância. Container precisa de dimensões. Gestures: cooperative por defeito, exclusive no standalone. Profile pode fixar desktop/mobile; por defeito usa pointer coarse. MaxPixelRatio por defeito 2. `renderer` permite um port alternativo sem tipos OpenLayers. `style(entity,{zoom,state})` fornece estilos locais.

- `loadMap(mapId,{snapshotId?,initialView?,viewState?})`: activa snapshot validado. Rejeita com AbortError quando cancelado/superseded.
- `getState`, `getMap`, `getEntity`, `getEntities`, `getLayers`: cópias dos dados públicos; getMap omite entidades.
- `setView({center,zoom})`, `fitBounds(bounds?,padding?)`, `focusEntity(id)`: comandos de câmara. Zoom é limitado pelos limites do mapa.
- `mapToScreen`, `screenToMap`: pixels CSS relativos ao container; sem conversões de DPR no consumidor.
- `pick(pixel)`: todos os hits ordenados pela apresentação; cluster contém os IDs de membros.
- `setLayerVisibility`, `setLayerOpacity`: valores da sessão.
- `selectEntity`, `clearSelection`: selecção única. Esconder layer/remover entidade limpa-a.
- `upsertEntities`, `removeEntities`: mutações em lote, locais à sessão. Upsert substitui a entidade completa.
- `activateContent(entityId,index)`: emite referência, sem fetch automático.
- `serializeViewState`, `parseViewState`, `applyViewState`: navegação sem manipular a URL.
- `on(type,callback)`: devolve unsubscribe.
- `destroy`: idempotente; comandos posteriores rejeitam.

Os eventos disponíveis são loadingchange, mapchange, viewchange, layerchange, entitieschange, selectionchange, hoverchange, mapclick, clusteractivate, contentactivate, error e warning. Viewchange distingue causa interaction/api/restore e settled. Hosts devem actualizar URLs no repouso e evitar round-trips de render através da framework em cada frame.

## Cartografia e medição

- `importLocalFeatures(input, { layerId, id?, origin?, scale?, yAxis })` em `@nox-map/core` lê uma FeatureCollection plana. `origin` é o canto superior esquerdo na grelha original, por defeito `[0, 0]`. `scale` multiplica as distâncias e vale 1 por defeito. Usar `yAxis: "up"` para ordenadas crescentes para norte ou `"down"` para coordenadas de imagem. A API preserva as propriedades como metadata. A [CLI](qgis.md) filtra as colunas a publicar.
- `measureLine(geometry, coordinateSystem)` recebe uma linha simples ou composta e devolve `{ length, units }`. Soma segmentos no plano local nas unidades do mapa. Em WGS84 soma distâncias de círculo máximo em metros numa esfera de raio médio. `formatDistance` em `@nox-map/controls` prepara o valor para a interface.
- `engine.on("mapclick", ({ position, hits, preventDefault }) => { … })` recebe coordenadas públicas e resultados do picking, incluindo cliques no fundo. Uma chamada síncrona a `preventDefault()` impede a selecção, limpeza ou activação do cluster desse clique. Renderers alternativos emitem o evento ao passar o segundo argumento de `callbacks.click(hits, position?)`.

A régua do Atlas usa este evento. A medição é temporária e fica fora do snapshot e do link de partilha.

## Links

Formato `#noxMap=<JSON percent-encoded>`, versão 1. Só inclui mapa/snapshot, câmara, selecção e visibilidade. Campos desconhecidos não são serializados. Campos opcionais inválidos originam diagnostics; identidade ou versão inválidas rejeitam o link. Limite de parsing: 64 KiB.

A ordem de precedência é câmara explícita do link → entidade sem câmara → initialView do host → initialView do manifest → bounds. Uma entidade activa o seu layer. Sem câmara, markers preservam o zoom e linhas e polígonos são enquadrados. Uma entidade inexistente gera um aviso e mantém o mapa. A ausência do mapa ou snapshot impede o carregamento.

Standalone usa replaceState para pan/zoom e pushState para mapa/selecção. Back/forward restaura sem persistir dados locais.

## Implementar MapDataSource

```ts
import type { MapDataSource } from "@nox-map/core";

const provider: MapDataSource = {
  async listMaps({ signal }) {
    /* catálogo normalizado */ throw new Error("Implement");
  },
  async getSnapshot({ mapId, snapshotId }, { signal }) {
    /* snapshot completo */ throw new Error("Implement");
  },
  async fetchAsset({ uri }, { mapId, snapshotId, signal }) {
    /* Blob */ throw new Error("Implement");
  },
};
```

O provider pode converter uma API externa, ficheiros ou referências opacas. getSnapshot sem snapshotId resolve o estado corrente e devolve ID concreto; com ID explícito, não faz fallback silencioso. IDs devolvidos devem corresponder ao pedido. Pedidos devem respeitar signal; o engine também protege contra providers que entreguem respostas antigas.

Autenticação está fora dos dados. O provider estático admite `request(url,signal)`, por exemplo para cookies ou headers limitados ao origin autorizado. Não enviar o mesmo bearer token indiscriminadamente para todos os URLs de assets: um provider que usa headers deve limitar destinos. Não introduzir credenciais em manifestos/links.

Não existem métodos write ou subscribe no contrato v1. A aplicação observa entitieschange e pode persistir por outro serviço. Para um futuro adapter NoX Sync: mapear catálogo, snapshots e referências de blobs; manter endpoints e IDs de vault apenas dentro desse adapter. A suite `tests/data-source-contract.ts` pode ser reutilizada para testar a conformidade.
