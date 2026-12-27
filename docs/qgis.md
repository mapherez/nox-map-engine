# Do QGIS ao NoX Atlas

Para desenhar um continente no browser e editar o terreno nos dois sentidos entre o editor e o QGIS, consulta [Map Studio](studio.md). O procedimento abaixo prepara um catálogo estático para o leitor.

O exemplo **The Quiet Coast** permite testar uma região fictícia de 100 × 80 km. Os nomes, as distâncias e o relevo servem para experimentar o motor. A escala de cada mundo é uma escolha do autor.

## Explorar a região

Com Node.js 24 e npm 11, corre estes comandos na raiz do repositório. A instalação e a compilação só são necessárias na preparação do projecto ou quando as dependências e os pacotes mudam.

```bash
npm ci
npm run build
npm run dev
```

Abre [o Atlas local](http://127.0.0.1:5173/) e escolhe **The Quiet Coast** em **Active map**. A barra de escala no rodapé acompanha o zoom e mostra a distância no centro da vista.

1. Clica em **Lantern Trail**. A viagem de The Watch a Northhaven passa por Grey Orchard e percorre 73,11 km. Desliga **Journeys** para explorar as estradas por baixo do percurso.
2. Escolhe **Measure** e toca em **The Watch** e **Grey Orchard**. A régua encaixa nos marcadores e indica 31,34 km em linha recta. Acrescenta pontos para experimentar desvios. A régua liga os pontos pela ordem escolhida e não calcula itinerários automáticos.
3. Usa **Undo last point** para corrigir o último ponto. Com o mapa focado, **Enter** acrescenta o centro da vista. **Done** ou **Escape** apaga o esboço. Podes partilhar uma viagem guardada seleccionando-a e usando **Share location**.

## Ver um mapa do QGIS sem mudar o catálogo

Guarda as edições das camadas no GeoPackage. O projecto `.qgz` guarda a configuração do QGIS e a CLI lê as geometrias directamente do `.gpkg`. Prepara um JSON com as camadas, os campos autorizados e a escala descritos abaixo.

Com o servidor de desenvolvimento activo, abre outro terminal na raiz do repositório. Substitui os caminhos de entrada pelos teus ficheiros.

```bash
npm run prepare-map -- import-gis /caminho/regiao.gpkg \
  --config /caminho/regiao.json \
  --out apps/standalone/previews/regiao-01
```

Abre [a pré-visualização local](http://127.0.0.1:5173/?preview=regiao-01). A CLI exige uma pasta de destino nova em cada importação. O parâmetro `preview` só funciona em desenvolvimento. A pasta `apps/standalone/previews/` fica excluída do Git e da versão de produção. Guarda fontes e notas privadas fora da raiz servida.

## Preparar uma região nova

Começa com um recorte pequeno. Define a largura física antes de desenhar a primeira estrada. Uma imagem de 2000 píxeis de largura a representar 100 km tem uma escala de 50 m por píxel. Uma estimativa de marcha pode então usar o comprimento real da estrada desenhada.

| Campo da configuração                               | Como escolher                                                                                                                                                                        |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `mapId`, `title`, `snapshotId`                      | Usa um ID estável para a região e um título legível. O snapshot inicial é `base` por defeito.                                                                                        |
| `extent`                                            | `[minX, minY, maxX, maxY]` na grelha de origem. Inclui todos os vértices e corresponde à imagem completa.                                                                            |
| `scale`, `units`                                    | A escala multiplica as distâncias originais. Para passar de metros a quilómetros usa `0.001` e `"km"`. A unidade por si só não converte distâncias.                                  |
| `yAxis`                                             | `"up"` por defeito para Y crescente para norte. Usa `"down"` se desenhares em píxeis a partir do canto superior esquerdo.                                                            |
| `background`                                        | Imagem opcional relativa ao ficheiro JSON, com a mesma proporção da extensão. A CLI usa a extensão explícita. O `.jgw` serve para alinhar a imagem no QGIS.                          |
| `layers`                                            | Ordem de desenho de baixo para cima. Cada camada precisa de `id` e `title`. `table` indica a tabela do GeoPackage e assume o valor de `id` por defeito.                              |
| `idField`                                           | Usa uma chave estável, como `atlas_id`. O valor por defeito é `fid` no GeoPackage ou `feature.id` em JSON. O Atlas combina o ID da camada e a chave, por exemplo `journeys:lantern`. |
| `labelField`, `descriptionField`, `metadataFields`  | O nome vem de `name` por defeito. A descrição e as colunas de metadata só são publicadas quando escolhidas. Confirma o conteúdo de `entities.json` antes de o partilhar.             |
| `style`, `visible`, `opacity`, `minZoom`, `maxZoom` | Controlam a apresentação. Consulta os [estilos de linhas e legendas](data-format.md#layers-entidades-e-estilos). Uma camada oculta continua no ficheiro exportado.                   |

O importador lê [GeoPackage](https://www.geopackage.org/spec140/index.html) com geometrias 2D simples ou compostas dos tipos listados no [formato de dados](data-format.md#mapas-geográficos), numa só grelha. Também aceita uma FeatureCollection com coordenadas locais para uma única camada sem `table`. A transformação desloca a origem, orienta Y e aplica uma escala uniforme. Faz previamente no QGIS qualquer reprojecção, conversão de curvas em segmentos ou remoção de Z/M. Para longitude e latitude usa a API geográfica `importGeoJSON`.

A saída contém `catalog.json`, `map.json` e `entities.json`. Quando há imagem de fundo, inclui uma miniatura e uma imagem WebP ou uma pirâmide de tiles para imagens grandes. Para publicar, copia apenas a saída revista e aponta `catalogUrl` em `apps/standalone/public/config.json` para o novo catálogo, ou acrescenta a entrada ao catálogo existente ajustando os caminhos relativos. O leitor só precisa dos ficheiros estáticos.
