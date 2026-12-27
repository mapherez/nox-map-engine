# Map Studio

O Studio guarda a costa, os biomas, as linhas e os lugares num projecto editável. O relevo é calculado no browser a partir dessas formas e de uma semente numérica. É possível começar com um ficheiro HTML portátil ou com o editor da aplicação.

Para correr os três serviços em contentores, consulta [Atlas no homelab](docker.md). O guia cobre o isolamento das redes, os volumes e a recuperação de uma cópia privada.

## Escolher o Studio

Depois de `npm run build`, abre um terminal por processo. Inicia primeiro `npm run engine:serve`. Esse processo gere a biblioteca SQLite e disponibiliza os módulos do mapa.

| Vista               | Comando                  | Endereço                                 | Onde ficam os dados                            |
| ------------------- | ------------------------ | ---------------------------------------- | ---------------------------------------------- |
| Studio privado      | `npm run studio:ui`      | [127.0.0.1:4275](http://127.0.0.1:4275/) | Biblioteca SQLite do Engine                    |
| Atlas publicado     | `npm run public:ui`      | [127.0.0.1:4276](http://127.0.0.1:4276/) | Edições ativas do Engine                       |
| Editor de ficheiros | `npm run preview:studio` | [127.0.0.1:4174](http://127.0.0.1:4174/) | Memória do separador e ficheiros descarregados |
| Viewer de exemplo   | `npm run preview:public` | [127.0.0.1:4173](http://127.0.0.1:4173/) | Catálogo de demonstração de leitura            |

Os dois últimos modos funcionam sem Engine. Os comandos locais anteriores `studio:serve` e `atlas:serve` também continuam disponíveis após o build completo. Usam as portas 4175 e 4176 em alternativa ao Engine. Mantém apenas um escritor sobre a biblioteca.

Para o [NoX Yard](docker.md), instala primeiro o Engine e depois as duas interfaces no mesmo host. Os Compose das interfaces publicam as portas em `0.0.0.0`. Abre o endereço LAN do servidor em 4275 para editar e 4276 para ler. O Studio ainda não tem login de utilizador. Restringe a 4275 à rede de confiança.

## Biblioteca privada

1. **Import** abre um `.atlas.json` v1 como cópia independente. **New** cria uma ilha. Se a biblioteca estiver vazia, podes simplesmente editar a ilha de exemplo. A primeira alteração confirmada cria o mapa e um mundo com o mesmo nome. Reabrir a raiz recupera o mapa gravado mais recentemente. Guarda o endereço `/?map=<id>` para regressar a um mapa específico.
2. **Library → Maps** permite escolher o mundo, criar outro em **New world** e abrir um mapa. **New map** e **Import** dentro da biblioteca usam o mundo escolhido. Na barra principal, usam o mundo do mapa aberto. **Duplicate** cria uma cópia do mapa activo com histórico próprio. O identificador curto distingue mapas com o mesmo título.
3. **Apply**, **Delete**, **Undo**, **Redo** e alterações das definições gravam uma nova revisão. Arrastar um vértice, escrever no formulário ou usar **Cancel** deixa a base intacta até confirmares uma alteração. Aguarda **Saved · v…** antes de fechar. A lista de desfazer e refazer pertence ao separador.
4. **Library → Versions → Restore** repõe uma versão anterior como nova revisão, depois de confirmação. A lista de desfazer recomeça vazia. As versões anteriores permanecem disponíveis, incluindo as notas que entretanto apagaste.
5. Se outro separador tiver avançado a revisão, **Version conflict** mantém as tuas alterações no separador. **Save as copy** cria um mapa separado. **Reload latest** pede confirmação antes de descartar alterações locais. Em **Save failed**, usa **Retry** quando o serviço voltar. **Export JSON** continua disponível para proteger o trabalho antes de fechar o separador, mesmo durante um conflito.
6. **Export JSON** inclui as notas privadas. **Map PNG** cria uma imagem. Nenhuma destas operações publica o mapa ou altera o catálogo público.

Para testar sem tocar no mapa de trabalho, usa **Duplicate**, muda um lugar ligado a uma região e espera por **Saved · v2**. Reinicia o serviço e abre a mesma ligação. Confirma que a região acompanhou o lugar e restaura a versão 1. Deves obter **Saved · v3**.

## Publicar uma edição

**O que vês no Preview.** O Studio mostra um mapa da edição candidata ao lado do resumo das alterações. Podes aproximar, alternar camadas e selecionar um elemento para conferir o nome e a descrição que o leitor vai receber. Essas ações só mudam a vista de revisão.

O [painel de revisão](../apps/standalone/src/studio/ReviewMap.svelte) carrega os recursos pela API privada e funciona com o Public desligado. A apresentação final pertence ao Public. Se o mapa não carregar ou a revisão expirar, volta atrás e gera um novo Preview.

O catálogo da porta 4276 começa vazio. Para experimentar sem publicar o teu livro, cria um mapa de teste em **New**, espera por **Saved · v1** e segue estes passos.

1. Abre **Publish** no Studio privado. Escreve um título público ou escolhe **Use map name**. A primeira edição começa sem elementos seleccionados. Usa a caixa de cada grupo para incluir o grupo inteiro ou marca os elementos um a um. Para ver terra firme, inclui a costa em **Terrain & regions**.
2. Confere os nomes. Seleccionar uma forma inclui a sua geometria e o nome apresentado. **Label & text** permite mudar o nome só para os leitores e escrever a descrição pública. Uma região sem nome pode ficar apenas desenhada no terreno. As notas privadas, os caminhos de autoria, as ligações externas e os ficheiros enviados ficam sempre excluídos. A camada de altitude é opcional. No leitor, as etiquetas dos rios e das estradas aparecem ao aproximar ou ao seleccionar a linha.
3. Escolhe **Preview**. O Engine gera o relevo, a miniatura, os ícones, as etiquetas e a lista pesquisável a partir da seleção. Confere o mapa e as listas de alterações em **Edition preview**. Usa **Back** para ajustar. O botão de publicação fica disponível quando o painel carrega a edição esperada.
4. **Publish edition** activa exactamente os ficheiros revistos. Abre [o Atlas publicado](http://127.0.0.1:4276/). As gravações seguintes no Studio deixam a edição visível intacta. O leitor continua a funcionar mesmo que pares o Studio.
5. Para publicar uma alteração, volta a **Publish**. O Studio recupera os nomes e as descrições públicos da edição activa para os mesmos identificadores e tipos. Elementos novos começam privados. As escolhas anteriores acompanham a geometria actual desses elementos. Revê tudo, incluindo os vértices partilhados com formas ocultas. Uma pré-visualização fica desactualizada se o rascunho ou a edição activa mudar noutro separador.
6. Para voltar atrás, usa **Publish → Editions → Preview → Republish edition**. Esta operação recupera os ficheiros exactos da edição anterior sem alterar o rascunho. Para retirar o mapa por completo, usa **Withdraw map** e confirma. **Library → Versions** continua a gerir apenas o histórico do rascunho.

**O que um leitor pode guardar.** A autorização inclui a geometria visível, o tipo e a representação visual, as dimensões do mapa, o título e os textos públicos. O conteúdo enviado ao browser pode ser copiado. A retirada bloqueia novos pedidos aos ficheiros antigos. Os separadores visíveis verificam o catálogo a cada 15 segundos e ao retomar a página, enquanto houver ligação. Cópias guardadas anteriormente permanecem fora do controlo do Atlas. Ao republicar uma edição arquivada, os seus URLs voltam a funcionar.

**Configuração.** O Public aceita `ATLAS_BASE_PATH=/atlas/` quando o proxy preserva o prefixo. Só o Engine usa `ATLAS_PUBLISHED_DIR` e `ATLAS_DATA_DIR` no modelo de três serviços. Mantém o cache desativado para que o leitor consulte o catálogo ativo. No modo local antigo, `studio:serve` e `atlas:serve` devem apontar para o mesmo diretório de edições. Consulta [os modos de execução](api.md#modos-de-execução).

**Arquivo privado.** Cada publicação cria uma edição imutável, identificada por `snapshotId`. As edições substituídas e retiradas ficam arquivadas em `assets/editions/` por tempo indeterminado, incluindo imagens e textos públicos antigos. Planeia espaço para estas cópias. O backup do Studio inclui o arquivo. O restauro numa pasta nova recupera o histórico e deixa a decisão de republicar ao autor. O volume de distribuição é separado.

## Dados e cópias de segurança

O serviço e os comandos de manutenção usam `ATLAS_DATA_DIR` ou, por omissão, `.atlas-data/` na raiz do projecto. Este directório está excluído do Git. O SQLite guarda mundos, mapas e revisões em `database/atlas.sqlite`. Cada revisão guarda um projecto inteiro. Ainda não há limpeza automática do histórico. As pastas `assets/` e `imports/` guardam ficheiros associados, incluindo o arquivo privado das edições em `assets/editions/`. A importação v1 lê o JSON para a base, preservando o ficheiro de origem. Guarda esse original.

Com o build feito, também podes importar pela linha de comandos. O segundo argumento opcional é o ID completo de um mundo existente. Cada invocação cria uma nova cópia.

```sh
npm run studio:import -- mundo.atlas.json
```

O comando de backup pode correr com o serviço ligado. Não edites manualmente os ficheiros associados durante a cópia. O comando sem argumentos cria uma pasta datada dentro de `backups/`. Para testar a recuperação com nomes explícitos, usa destinos novos ou vazios.

```sh
npm run studio:backup -- .atlas-data/backups/ensaio
npm run studio:restore -- .atlas-data/backups/ensaio .atlas-data/recuperado
ATLAS_DATA_DIR=.atlas-data/recuperado ATLAS_STUDIO_PORT=4178 npm run studio:serve
```

Abre [a biblioteca recuperada](http://127.0.0.1:4178/) e confere o mapa e as versões. O restauro compara os ficheiros com o manifesto SHA-256, valida os projectos, as chaves externas e a integridade SQLite. Uma pasta incompleta ou alterada deve ser descartada como fonte de recuperação. Usa apenas backups de confiança. O manifesto permite detectar danos acidentais.

Para retomar o trabalho numa base recuperada, pára o serviço de teste e configura `ATLAS_DATA_DIR` com o caminho recuperado no arranque habitual. Conserva a base antiga até confirmares o resultado. Para uma cópia independente, guarda o directório completo do backup noutro disco privado. Copiar apenas o ficheiro SQLite com o serviço activo pode perder transacções recentes.

## API local

O Studio encaminha os pedidos da [API privada v1](api.md#api-privada-v1) para o Engine, preservando a origem da página e a sessão.

A porta privada do Engine usa `ATLAS_STUDIO_PORT` (4175 por omissão). A página do Studio e a API usam a mesma origem. `ATLAS_STUDIO_ORIGINS` permite acrescentar origens exactas, separadas por vírgula, sem caminhos ou barra final. A lista de origens é independente da interface de rede escolhida com `ATLAS_BIND_HOST`. O servidor valida o host, o contexto do pedido, a origem das escritas e o cabeçalho `X-Atlas-Session` obtido em `GET /api/v1/private/session`. O token muda ao reiniciar o serviço. Os pedidos privados usam a política de referência `same-origin` para que o Firefox e o WebKit mantenham a origem das escritas. Não existe CORS aberto. O token protege os pedidos do browser e não identifica o utilizador.

As rotas abaixo são relativas a `/api/v1/private`. As escritas usam JSON. O tamanho máximo do projecto é 8 MiB e há 1 KiB adicional para o envelope. O modelo aceita até 2 000 elementos e 30 000 vértices. Um projecto inválido ou com versão desconhecida é rejeitado. Uma revisão de base desactualizada devolve HTTP 409.

| Método e rota             | Dados e efeito                                                                                                         |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `GET /library`            | Mundos e mapas, com a revisão e a data da última gravação                                                              |
| `POST /worlds`            | `name` cria um mundo                                                                                                   |
| `POST /maps`              | `project` cria um mapa. Sem `worldId`, cria também o mundo                                                             |
| `GET /maps/:id`           | Mapa, metadados e projecto actual                                                                                      |
| `PUT /maps/:id`           | `base` e `project` acrescentam uma revisão                                                                             |
| `GET /maps/:id/history`   | Versões da mais recente para a mais antiga, sem carregar todas as geometrias                                           |
| `POST /maps/:id/restore`  | `base` e `revision` restauram uma versão anterior do mesmo mapa                                                        |
| `GET /maps/:id/editions`  | Edição activa, selecção pública em uso e histórico privado                                                             |
| `POST /maps/:id/preview`  | `base`, `previous` e uma de duas opções, `selection` para gerar uma edição ou `restore` com um identificador arquivado |
| `POST /maps/:id/publish`  | `ticket` emitido pela pré-visualização, verificado de novo antes da activação                                          |
| `POST /maps/:id/withdraw` | `base` e `previous` retiram o mapa se o rascunho e a edição activa ainda coincidirem                                   |

Na primeira edição, `previous` é `null`. O Engine mantém em memória até quatro pré-visualizações por processo durante um máximo de 20 minutos. Uma revisão expirada ou perdida num reinício exige nova pré-visualização. A API devolve HTTP 409 se o rascunho ou a publicação tiver mudado desde a pré-visualização.

## Primeiro mapa

Depois de instalar as dependências do projecto, executa `npm run dev` e abre [Map Studio](http://127.0.0.1:5173/studio.html). Um HTML portátil já inclui o editor e um projecto inicial. Abre-o directamente no browser.

1. Em **New**, escolhe o nome e as dimensões em quilómetros. O rectângulo inclui o oceano. A roda dentada permite alterar o nome, a semente e a escala. Mudar as dimensões altera proporcionalmente as posições e as distâncias.
2. Em **Terrain & water**, escolhe **Coastline 1**. Arrasta os círculos maiores para mover vértices. Um círculo menor entre dois vértices insere outro. **Remove vertex** remove o vértice seleccionado. **Apply** recalcula o mapa. **Cancel** descarta a edição em curso.
3. **Add feature** cria uma forma nova. Um clique coloca um marcador. Para rios e estradas escolhe pelo menos dois pontos. Para polígonos usa três ou mais. Os polígonos fecham automaticamente. As zonas de montanha, floresta, deserto e costa rochosa só alteram o relevo em terra. A união de todas as formas **Coastline** define a terra firme.
4. Selecciona um nome no mapa ou na lista e usa **Edit feature**. Se um lugar coincidir exactamente com um vértice de uma linha ou região, podes mover ambos. Desmarca **Move shared vertices** para os separar. A seta **Undo** reverte a última alteração aplicada, incluindo a eliminação de uma forma. **Redo** repõe a alteração.
5. Alterna entre **Physical** e **Elevation**. O rodapé mostra a posição local em km a partir do canto superior esquerdo e a altitude sintética do terreno em metros. **Measure** soma as distâncias no plano entre os pontos escolhidos. A medição desaparece com **Done**.
6. No editor de ficheiros ou HTML portátil, antes de fechar, usa **Save project**. O browser descarrega um ficheiro `.atlas.json`. Usa **Open** para retomar esse ficheiro. **Map PNG** exporta o mapa completo com a vista e as legendas escolhidas, a 2400 píxeis no lado maior.

Nestes modos, os projectos ficam na memória do separador. O ficheiro portátil mantém a sua versão inicial. O JSON e o HTML portátil incluem as notas de cada lugar. Revê o que partilhas.

## QGIS

O editor usa FeatureCollections locais com um objecto `atlas` de versão 1. Os pares de coordenadas no ficheiro são metros numa grelha cartesiana com origem no canto inferior esquerdo. Os campos `width` e `height` estão em km. Os projectos são locais, sem associação a uma região terrestre.

Na raiz do repositório, para converter um projecto para [GeoPackage](https://www.geopackage.org/spec140/index.html) e voltar a abrir uma revisão do QGIS, usa estes comandos em etapas separadas. Cada destino tem de ser novo.

```bash
npm run studio:gis -- mundo.atlas.json mundo.gpkg
```

No QGIS, edita as camadas e guarda as alterações no GeoPackage. Mantém o sistema de referência e a tabela `atlas_project`. Para um elemento novo, preenche `atlas_id` com uma chave de texto única em todo o projecto e escolhe um `kind` da tabela. Usa `name` e `description` para o nome e as notas.

| Camada  | Geometria 2D                 | Valores de `kind`                               |
| ------- | ---------------------------- | ----------------------------------------------- |
| places  | Ponto                        | `city`, `place`, `tree`, `cave`, `pillar`       |
| paths   | Linha simples                | `river`, `road`                                 |
| terrain | Polígono simples sem buracos | `land`, `mountains`, `forest`, `desert`, `rock` |

```bash
npm run studio:gis -- mundo.gpkg mundo-v2.atlas.json
```

Abre o JSON resultante com **Import** no Studio privado ou **Open** no editor de ficheiros. A conversão lê apenas estes campos e a ordem de apresentação. Mantém o original para conservar outras colunas ou estilos QGIS. Para GeoPackages de outras origens, usa [o importador GIS](qgis.md).

## Cópia portátil e rascunhos locais

```bash
npm run studio:pack -- mundo-v2.atlas.json mundo.html
```

O HTML inclui o código, os símbolos e o projecto e funciona sem servidor. Os utilizadores do editor podem guardar as suas próprias versões em JSON.

Em desenvolvimento, `/studio.html?draft=teste` lê `apps/standalone/previews/teste/world.atlas.json`. Esta pasta está excluída do Git e das duas compilações. Quem tiver acesso ao servidor de desenvolvimento pode abrir as pré-visualizações. Em `dist-studio/`, os parâmetros de rascunho são ignorados e **Open** carrega o ficheiro escolhido pelo utilizador.

## Limites do modelo

A escala horizontal é definida pelo autor. As altitudes e profundidades são estimativas visuais. Os rios seguem os pontos de controlo desenhados e escavam vales no modelo. O editor não simula bacias hidrográficas nem garante que um rio desça sempre. As figuras dos lugares são símbolos cartográficos e a sua altura visual é independente da altitude. A escala e os nomes podem ser revistos a qualquer momento.
