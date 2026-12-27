# Atlas e Codex · Plano de implementação e continuidade

**Ponto de situação em 27 de dezembro de 2026** · Repositório `nox-map-engine` · Branch `master` · Base local `296148b` mais alterações por integrar.

> **Retomar aqui · fase 5.** Os seis pontos da [fase 4B](#fase-4b-separar-o-engine-das-interfaces) foram implementados. A [ADR 004](architecture.md#adr-004-map-engine-central-e-interfaces-independentes) descreve os três serviços, as [APIs e módulos v1](api.md#contratos-da-fase-4b) e os limites entre as aplicações.
>
> **Estado local.** O fluxo com Engine, Studio, Public e um consumidor independente passou em Chromium. Existem [três Compose](docker.md) e [releases independentes](../DEVELOPMENT.md#releases-independentes). A execução em Docker multiarch, o primeiro CI remoto, a publicação no GHCR e a instalação no homelab continuam por confirmar. Não há login no Studio. Manter a rede privada e preservar os dados locais.

| Para encontrar                                    | Consultar                                                       |
| ------------------------------------------------- | --------------------------------------------------------------- |
| Objetivo, decisões e demonstração                 | [Produto](#produto) · [Estado atual](#estado-atual)             |
| Login, homelab e notas do Obsidian                | [O que o Codex faz hoje](#o-que-o-codex-faz-hoje)               |
| Fronteiras entre apps, dados e publicação         | [Arquitetura aprovada](#arquitetura-aprovada)                   |
| Sequência, dependências e critérios de aceitação  | [Plano de trabalho](#plano-de-trabalho)                         |
| Testes, decisões em aberto e passagem de contexto | [Verificação](#verificação) · [Próxima sessão](#próxima-sessão) |

## Produto

O autor escreve um livro e prefere desenvolver a história à medida que descobre a geografia. Quer poder partir de um esboço, redesenhar uma região ou importar um mundo inteiro sem programar. O motor deve continuar a servir outros autores, histórias e mapas. O [mapa das Westlands no MapDruid](https://mapdruid.com/wheel-of-time/maps/westlands) é a referência de exploração. [QGIS](https://github.com/qgis/) é uma ferramenta opcional de autoria cartográfica.

### Decisões acordadas

- **Identidade.** Manter os repositórios `nox-map-engine` e `nox-wiki-codex`. Os produtos da família chamam-se **NoX Atlas** e **NoX Codex**. Na experiência do livro, a marca é a do universo e as opções visíveis são apenas **Codex** e **Atlas**. Títulos, logótipos, metadados e tema devem ser configuráveis.
- **Uma entrada, duas vistas.** O leitor pode escolher a vista inicial ou entrar por um link direto para uma página ou localização. Cada produto também deve funcionar isoladamente. Usar Svelte 5, TypeScript e Vite+ para a interface. Manter a API do motor independente da framework.
- **Três imagens.** O Engine central é reutilizável por qualquer aplicação. O Studio é a interface privada e o Public é a interface de leitura. Cada um tem CI, build, versão e release próprios. O Studio pode estar parado enquanto o Public consulta o Engine.
- **Dados.** O Engine gere SQLite e ficheiros persistentes. O Studio escolhe o que publicar. O Engine limita os pedidos públicos às edições ativas. Guardar um rascunho, publicar conteúdo e lançar software são operações independentes. O Codex mantém os textos sincronizados com o Obsidian.
- **Distribuição.** Manter projetos Compose independentes no NoX Yard, acessíveis na LAN sem pedir o IP do servidor. O autor gere o encaminhamento e o Cloudflare. Manter a exportação HTML portátil privada.
- **Ordem.** Separar os ciclos de distribuição antes de avançar para a experiência visual, a navegação entre produtos, a cartografia avançada e a narrativa.

### A experiência que deve orientar o desenho

1. **Atlas → Codex.** Ao selecionar uma cidade, manter o mapa visível e abrir um cartão com título, excerto e, se existir, imagem da página relacionada. Testar painel à direita e cartão ancorado ao elemento. Em ecrãs pequenos, testar uma folha inferior. A posição final está em aberto.
2. **Expandir.** O cartão transforma-se na página do Codex. Preservar a seleção, a câmara e as camadas. Ao voltar, recuperar o mesmo enquadramento, o foco e o cartão. Uma página longa deve conservar também a sua posição de leitura.
3. **Codex → Atlas.** O Codex monta o seu próprio minimapa com os dados e o módulo de mapa do Engine. Ao expandir, abrir o mapa completo com o elemento selecionado. O mesmo destino deve funcionar por URL, recarregamento e histórico do browser.
4. **Transições.** Usar componentes Svelte, máscaras CSS, transições de posição e carregamento antecipado seletivo. Mostrar primeiro a informação disponível. Uma rede lenta, um artigo indisponível ou uma preferência por movimento reduzido devem preservar a navegação. Evitar recarregar a aplicação ou reconstruir o mapa em cada troca.

## Estado atual

**Para ver a aplicação atual** depois de `npm run build`, iniciar `npm run engine:serve` e depois `npm run studio:ui` em [4275](http://127.0.0.1:4275/) e `npm run public:ui` em [4276](http://127.0.0.1:4276/). `preview:studio` e `preview:public` servem as versões estáticas. Ver [modos de execução](studio.md#escolher-o-studio).

Esta secção descreve a cópia local na data acima. Uma parte substancial do trabalho do mapa ainda está no diretório de trabalho, incluindo ficheiros novos. Um clone de `master` pode ter menos funcionalidades. Conferir `git status --short --branch`, `git diff` e os ficheiros sem seguimento antes de editar. O histórico do Git por si só é insuficiente para reconstruir esta sessão.

| Área         | O que existe                                                                                                                                 | Onde começar                                                                                                                                                                             |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Motor        | TypeScript, eventos, câmara, seleção, estilos, geometrias, referências de conteúdo e carregamento de versões                                 | [Arquitetura](architecture.md), [API](api.md), [tipos](../packages/core/src/types.ts), [engine](../packages/engine/src/index.ts)                                                         |
| Renderização | OpenLayers, raster e mosaicos, pontos, linhas, polígonos, rótulos, camadas e controlos                                                       | [Renderer](../packages/renderer-openlayers/src/index.ts), [controlos](../packages/controls/src/index.ts)                                                                                 |
| Leitor       | Svelte 5 e TypeScript, catálogo estático, pesquisa, régua, partilha e ligações diretas                                                       | [Arranque](../apps/standalone/src/bootstrap.ts), [Viewer](../apps/standalone/src/Viewer.svelte), [formato](data-format.md)                                                               |
| Studio       | Desenho de costa, rios e biomas, marcadores, notas, vértices partilhados, desfazer/refazer, relevo por semente, altitude, imagens e projetos | [Guia](studio.md), [interface](../apps/standalone/src/studio/Studio.svelte), [modelo](../packages/engine/src/authoring/world.ts), [terreno](../packages/engine/src/authoring/terrain.ts) |
| Persistência | Serviço privado em Node, SQLite, importação v1, biblioteca, gravação automática, conflitos, versões, backup e restauro                       | [Servidor](../apps/server/main.ts), [armazenamento](../apps/server/store.ts), [sessão](../apps/standalone/src/studio/persistence.svelte.ts), [API e operação](studio.md)                 |
| Intercâmbio  | GeoPackage, dados vetoriais locais, mapas estáticos, ficheiro portátil                                                                       | [Guia QGIS](qgis.md), [conversor](../scripts/studio-gis.ts), [empacotador HTML](../scripts/pack-studio.ts)                                                                               |
| Publicação   | Seleção explícita por revisão, pré-visualização, publicação, reversão, retirada e leitor independente                                        | [Guia](studio.md#publicar-uma-edição), [painel](../apps/standalone/src/studio/Publish.svelte), [publicação](../apps/server/publisher.ts), [leitor](../apps/reader/main.ts)               |
| Distribuição | npm workspaces, Vite+ 1.6.0, seis pacotes, hooks, CI e release                                                                               | [Desenvolvimento](../DEVELOPMENT.md), [build](../scripts/build.mjs)                                                                                                                      |
| Docker       | Compose para GHCR e build local, Viewer e Studio para Linux AMD64 e ARM64, volumes e recuperação                                             | [Guia](docker.md), [Dockerfile](../Dockerfile), [ensaio](../scripts/test-docker.mjs), [publicação](../scripts/release-images.mjs)                                                        |

**Limites da versão local**

1. O [build](../scripts/build.mjs) separa os módulos e o servidor do Engine das duas interfaces. O [servidor HTTP de cada interface](../apps/standalone/host/main.ts) encaminha rotas autorizadas para o Engine. Fora do Docker, os comandos npm escutam por omissão em loopback. O acesso privado continua a depender da máquina e da rede.
2. **Studio privado em 4275.** Abre o mapa com gravação mais recente ou o mapa indicado por `?map=<id>`. **Import** cria uma cópia independente. **Apply** gera uma revisão. Aguardar **Saved · v…**. **Library → Versions** permite restaurar. **Export JSON** inclui notas. No editor estático em 4174, em desenvolvimento e no HTML portátil, usar **Open** e **Save project** para os ficheiros locais. Esses modos só guardam alterações no separador até à exportação.
3. **Atlas publicado em 4276.** A primeira seleção de **Publish** começa vazia. O [adaptador de cartografia](../packages/engine/src/authoring/cartography.ts) recebe uma projeção filtrada ao gerar a edição. **Preview** apresenta os ficheiros candidatos num painel do Studio. **Publish edition** ativa a edição no leitor. **Editions** permite voltar a uma edição anterior ou retirá-la. A porta 4173 continua a servir as demonstrações estáticas.

### Retomar um mapa sem alterar o original

- **Caso reproduzível.** Abrir The Quiet Coast no Viewer. O mapa servido está em `apps/standalone/public/maps/quiet-coast/`. A região também tem um artigo de demonstração no Codex, `dist/atlas/the-quiet-coast.md`. É um bom primeiro teste entre produtos.
- **Caso privado.** O trabalho corrente está na biblioteca do Studio. Para testar, usar **Library → Duplicate**. Para recuperar o primeiro esboço, localizar `apps/standalone/previews/<id>/world.atlas.json`. Ler `atlas` e as cinco entidades com nome antes de sugerir geografia. As notas aí guardadas contêm as referências narrativas. A escala de 3600 × 2400 km, incluindo oceano, os cursos de água, a costa e o relevo adicional são provisórios. O primeiro esboço contém 22 elementos. Os rios seguem pontos desenhados e as altitudes são ilustrativas.
- **Teste de continuidade.** Numa cópia, mover o marcador central que partilha um vértice com uma região. Com **Move shared vertices** ligado, a região acompanha-o. Desfazer, repetir com a opção desligada e confirmar que só o marcador se move. Guardar, reabrir e validar posições, notas e semente.
- **Ficheiros locais.** Preservar a biblioteca do Studio, os backups e os projetos privados em `apps/standalone/previews/`. As exportações antigas foram removidas. Os testes de importação GIS usam apenas o GeoPackage e a configuração em `tests/fixtures/` com a imagem do mapa já existente.
- **Privacidade.** `.atlas-data/` e `apps/standalone/previews/` estão excluídos do Git. Guardar cópias privadas fora de qualquer processo de limpeza. O contexto Docker usa uma lista explícita em [.dockerignore](../.dockerignore). Continuar a excluir estes dados dos artefactos de CI e de qualquer pasta servida. Num clone sem estes dados, testar com o exemplo público e um projeto sintético.

Com as dependências instaladas, correr `npm run dev` na raiz. O leitor abre em [127.0.0.1:5173](http://127.0.0.1:5173/) e o [Studio](http://127.0.0.1:5173/studio.html) aceita `?draft=<id>` em desenvolvimento. Para o fluxo GIS do leitor usar `?preview=<id>`. Os dois formatos são diferentes. Os guias [Studio](studio.md) e [QGIS](qgis.md) documentam a conversão e as unidades.

## O que o Codex faz hoje

Evidência dos repositórios vizinhos, com caminhos relativos a cada raiz. Referências locais em 26 de dezembro de 2026 — `nox-wiki-codex` em `9b76905`, `nox-backend` em `28d4505` e `nox-sync` em `4024492`. Voltar a confirmar os contratos quando mudar a revisão.

### Acesso privado

**O Admin do Codex consultado não implementa login de utilizador com NoX Auth.** Há três mecanismos distintos.

| Mecanismo          | Comportamento observado                                                                                                                                                                                                                                                                                               | Evidência em `nox-wiki-codex`                                                                                                      |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Rede               | O Compose publica o Reader em `127.0.0.1:3000` e o Admin em `127.0.0.1:3001` por defeito, com redes separadas. A aplicação no container escuta em `0.0.0.0:3000`. O endereço publicado no host limita o acesso direto ao próprio host. O acesso a partir de outro equipamento da LAN depende da configuração efetiva. | `compose.yml`, `compose-admin.yml`, `compose.deploy.yml`, `compose-admin.deploy.yml`, `Dockerfile`                                 |
| Pedidos do Admin   | O servidor valida o host, a origem e o contexto do pedido. Para alterações exige origem permitida e `X-Wiki-Token`. O token é fornecido por `/api/admin/session` e não identifica uma pessoa. As rotas administrativas só são montadas em modo Admin.                                                                 | `apps/server/src/http/{application,security,admin-routes}.ts`, `apps/server/src/config.ts`, secção de segurança do README          |
| Ligação ao Backend | O utilizador configura uma chave de API para o Admin consultar o vault. O login NoX do painel do Backend e a chave desta integração são independentes do acesso ao Admin da wiki.                                                                                                                                     | `apps/server/src/services/nox-sync.ts`, `apps/server/src/http/nox-routes.ts`, `nox-backend/docs/client-api.md` e README do Backend |

A verificação local não encontrou containers Wiki/Codex em execução pelos nomes esperados. O encaminhamento real no homelab, eventuais automatismos privados, a versão instalada e a configuração do túnel não foram verificados. Não presumir que toda a LAN tem acesso ou que um proxy nunca expõe o Admin. No Atlas, restringir o Studio à LAN de confiança e encaminhar tráfego público apenas para o Viewer. A gestão do Cloudflare permanece fora desta intervenção. Uma futura exposição remota do editor exige decidir primeiro como autenticar e autorizar o acesso.

### Do Obsidian até ao mapa

O autor trabalha no Obsidian e descreve o seu vault como sincronizado com o Codex através do `nox-backend`. O objetivo é editar texto uma só vez e vê-lo refletido onde for utilizado, respeitando a visibilidade de cada versão.

| Etapa              | Implementação encontrada                                                                                                                                                      | Implicação para o Atlas                                                                                                                 |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Obsidian → Backend | O plugin em `nox-sync/plugin/src/main.ts` e o seu README documentam sincronização manual do vault.                                                                            | Confirmar automatismos adicionais do homelab antes de planear um segundo mecanismo.                                                     |
| Backend → Codex    | O Admin lista vaults e ficheiros, prepara a importação, apresenta conflitos e aplica a seleção confirmada. A integração lê o vault. Uma alteração importada fica em rascunho. | A revisão privada só pode aparecer no contexto privado. O Atlas não recebe a chave do vault nem escreve no Obsidian.                    |
| Codex → Reader     | A publicação é explícita. O Reader acompanha a versão publicada e emite eventos de publicação.                                                                                | Atualizar o cartão público quando mudar a edição autorizada do Codex, sem exigir nova versão do software ou recalcular o terreno.       |
| Reader → Atlas     | A integração entre produtos ainda está por construir.                                                                                                                         | Reutilizar os contratos de leitura, os IDs, os aliases e os eventos existentes. Uma gravação no Obsidian não equivale a uma publicação. |

Fontes no Codex — secção **NoX Sync integration** do README, `apps/web/src/admin/NoxSyncPanel.svelte`, `apps/server/src/services/{nox-sync,wiki-service,publication}.ts`, `test/nox-sync.test.ts` e `test/publication.test.ts`.

### Peças que já se podem aproveitar

- O Codex exporta `CodexReader`, `WikiClient`, tipos e tema a partir de `apps/web/src/lib/reader/index.ts`. O componente Svelte admite `apiBase`, `basePath`, `path`, `onNavigate`, `onPage` e `onPublication`. Este ponto de entrada é interno ao Codex. O Atlas usa os contratos de leitura do Codex e links para artigos, sem importar a aplicação.
- O Reader tem `GET /api/page?path=atlas%2Fthe-quiet-coast.md`, `GET /api/navigation` e `GET /api/events`. O evento SSE `publication` identifica a revisão. A página tem `id`, `path`, `aliases`, `revision`, título e HTML. O pedido por caminho admite aliases. Um pedido público por ID ou um endpoint de cartões seria trabalho novo.
- Os percursos da wiki são construídos por `packages/contracts/routes.ts`. Respeitar o prefixo do site. A política atual do Codex restringe ligações a dados à própria origem e impede o embebimento em frames. Priorizar componentes e uma API pública sob a mesma origem. Avaliar encaminhamento de leitura em função do ambiente real.
- No Atlas já há `ContentRef`, `contentactivate`, `selectionchange`, `mapId`, `snapshotId`, `ViewState` e links `#noxMap=`. Hoje o Viewer abre referências URL e trata outros tipos como referências externas. Criar um adaptador para o Codex na aplicação. Manter a biblioteca utilizável em aplicações sem wiki.

## Arquitetura aprovada

A [ADR 004](architecture.md#adr-004-map-engine-central-e-interfaces-independentes) é a referência para a separação das aplicações. O termo **Viewer** nos registos anteriores designa o frontend de leitura completo. O **renderer** desenha o mapa e é apenas uma parte do motor. O pacote TypeScript `@nox-map/engine` é uma das peças existentes do serviço Map Engine.

| Componente   | Responsabilidade após a fase 4B                                                                     |
| ------------ | --------------------------------------------------------------------------------------------------- |
| Engine       | Gere SQLite e ambos os volumes, serve os módulos e separa as duas APIs em redes distintas.          |
| Studio       | Revê a edição candidata no painel privado e confirma com o mesmo identificador de revisão.          |
| Public       | Consulta apenas o catálogo e os recursos ativos da API pública. Pode funcionar com o Studio parado. |
| CI e release | O push seleciona componentes afetados. Cada tag publica apenas a imagem pedida.                     |

### Responsabilidades e dados

**Modelo inicial.** `worlds` agrupa `maps` de continentes, regiões, cidades ou interiores. Cada mapa define dimensões, unidades, semente, versão e `layers`. As `features` guardam ID estável, tipo, geometria, estilo e visibilidade. Separar notas de autor e descrição pública. Usar `assets` para metadados e referências a ficheiros, `content_refs` para ligações a artigos, `revisions` para recuperar edições e `publications` para as versões efetivamente publicadas.

**Identidade.** Uma referência lógica deve sobreviver a renomeações. Associar uma entidade pelo par `mapId` e `entityId` à identidade da coleção e ao `pageId` do Codex. Manter o caminho conhecido para resolver o contrato atual. Verificar sempre a identidade devolvida. Permitir vários artigos por local e vários locais por artigo. Usar `snapshotId` quando for importante reproduzir uma edição específica, por exemplo, um capítulo.

**Conteúdo público.** A autorização para aparecer no mapa e a autorização para publicar o artigo são independentes. Um cartão público requer uma referência autorizada e uma página pública disponível. Uma alteração editorial publicada deve atualizar o cartão. Uma página retirada deve deixar de aparecer, incluindo nos resultados e pré-visualizações em cache. Nunca recorrer à API privada quando a pública falha.

## Plano de trabalho

As fases 1–4 descrevem a implementação inicial com duas imagens. A fase 4B substitui essa arquitetura como destino de distribuição. A validação externa da versão antiga continua opcional. As caixas em aberto registam trabalho futuro.

| Fase | Entrega observável                                          | Depende de                               |
| ---- | ----------------------------------------------------------- | ---------------------------------------- |
| 1    | Leitor e editor distintos sobre o mesmo motor               | Preservar a base atual                   |
| 2    | Fechar o Studio e retomar o projeto guardado                | 1                                        |
| 3    | Publicar uma edição e continuar a escrever em privado       | 1–2                                      |
| 4    | Base inicial com duas imagens e distribuição conjunta       | 1–3                                      |
| 4B   | Engine central e duas interfaces com releases independentes | 4                                        |
| 5    | Navegação fluida e identidade visual do livro               | 4B                                       |
| 6    | Cartografia mais expressiva e controlável                   | 1–5                                      |
| 7    | Cartões, páginas e minimapas nos dois sentidos              | 3 e 5, com contratos previstos desde 1–2 |
| 8    | Exploração por época, viagem ou capítulo                    | 3 e 7                                    |

### Fase 1 · Separar o Viewer e o Studio

- [x] Registar o estado de partida. Os testes de referência cobriam 51 casos unitários, 75 de browser e 6 de produção, com 5 exclusões de plataforma.
- [x] Separar as compilações mantendo os caminhos do Viewer. Bloquear módulos privados, ficheiros de autoria e ligações ao editor na distribuição pública. Sincronizar também as versões do workspace da aplicação no ensaio de release.
- [x] Dividir os testes de produção entre [leitura](../tests/production/production.spec.ts) e [edição](../tests/production/studio.spec.ts), em portas separadas. Verificar os pedidos a rotas privadas e a rejeição de escritas no servidor de teste.
- [x] Integrar Svelte 5 com o Vite+ e partilhar [MapCanvas](../apps/standalone/src/MapCanvas.svelte). Verificar montagem, seleção, redimensionamento, mudança de mapa e cancelamento de workers ao [desmontar](../tests/browser/svelte.spec.ts).
- [x] Migrar a pesquisa, seleção, camadas e detalhes do Viewer, bem como os formulários, histórico e ferramentas do Studio. Preservar os pacotes, o fluxo GIS e o HTML portátil privado.

**Aceitação.** Abrir The Quiet Coast numa subpasta, selecionar um local, usar a régua, recarregar um link e voltar pelo histórico. No destino público, pedir `studio.html`, uma pré-visualização e rotas de escrita não deve entregar o editor nem alterar dados. No privado, editar e reabrir um mapa deve manter o resultado. Demonstrar os dois builds separadamente.

### Fase 2 · Studio persistente

- [x] Criar a API privada Node.js/TypeScript, com configuração de origens locais, validação de pedidos, limites de entrada, migrações SQLite e diretórios de dados configuráveis. Dar ao Studio uma biblioteca de mundos e mapas.
- [x] Importar o projeto `.atlas.json` v1 numa transação. Preservar IDs, coordenadas, escala, semente, nomes, notas e ordem. Tratar colisões e versões desconhecidas sem substituir o original. Inicializar as notas existentes como privadas.
- [x] Manter um único conversor entre a grelha do editor em km, com Y para baixo, e o formato de intercâmbio em metros, com Y para cima. Usar testes com posições assimétricas para detetar inversões e fatores de escala.
- [x] Gravar automaticamente alterações confirmadas. Mostrar estados de gravação, erro e conflito. Manter a edição parcial cancelável. Comparar a revisão de base para evitar que um segundo separador apague alterações. Separar desfazer/refazer da recuperação de versões persistidas.
- [x] Permitir duplicar, exportar, reimportar e restaurar um projeto. Preparar cópia consistente da base e dos ficheiros associados, restaurar numa pasta vazia e verificar o resultado. Continuar a permitir HTML privado e intercâmbio GeoPackage.

**Decisão implementada.** SQLite v1 guarda `worlds`, `maps` e `revisions`. Cada revisão inclui uma cópia integral do projeto v1 com as notas privadas e ordem original. A API compara `base` na transação, rejeita dados desatualizados com HTTP 409 e cria uma revisão ao restaurar. A lista de desfazer e refazer pertence ao separador. A retenção é integral, sem limpeza automática. As pastas de ficheiros associados entram no backup. Camadas, recursos, referências editoriais e publicações do modelo proposto serão acrescentados à medida que forem necessários. A projeção pública parte de uma revisão fixa e usa descrições próprias para o leitor.

**Aceitação.** Importar uma cópia, mover um marcador ligado a um polígono, aguardar confirmação, fechar o browser, reiniciar o serviço e confirmar o estado. Simular conflito e falha de escrita. Demonstrar recuperação de uma versão anterior sem mudar a edição pública.

### Fase 3 · Publicação e privacidade

- [x] Definir visibilidade de mapas, camadas, entidades, campos, ligações e recursos. Aplicar por defeito a opção privada a conteúdo novo ou ambíguo. Mostrar o que vai entrar, mudar e sair antes de publicar.
- [x] Construir uma versão a partir de uma revisão fixa, com uma lista explícita de campos permitidos. Gerar terreno, miniaturas, índices, etiquetas e imagens a partir dos dados aprovados. Um local removido do JSON ainda pode estar desenhado num raster.
- [x] Produzir catálogo, manifestos, entidades e recursos compatíveis com o leitor estático. Validar todas as referências e pré-visualizar exatamente a saída pública. Atribuir um `snapshotId` imutável distinto da versão do software.
- [x] Ativar a nova versão só quando estiver completa. Permitir reverter, retirar conteúdo e invalidar caches. Guardar versões retiradas em área privada quando devam deixar de ser acessíveis. Uma falha a meio mantém a edição anterior.
- [x] Testar com uma nota, uma imagem e um lugar fictícios marcados como privados. Inspecionar também a resposta HTTP, a pesquisa, os ficheiros estáticos, o mapa gerado, os índices e URLs antigas. Não incluir o JSON de autoria, o GeoPackage ou o HTML portátil no serviço público.

**Decisão implementada.** A seleção inclui título, formas, nomes e descrições públicas. As camadas dependem das formas selecionadas. A altitude é opcional. Notas, ligações e ficheiros importados são sempre privados nesta fase. Os ícones percorrem uma lista limitada aos símbolos incorporados. A pesquisa é derivada das entidades aprovadas. Terreno e miniatura são recalculados num worker. O Studio compara a revisão e a publicação ativa antes de trocar o catálogo. As edições substituídas e retiradas ficam arquivadas em `assets/editions/` sem expiração automática. O backup inclui o arquivo. Recuperar um backup permite republicar depois de rever.

**Modelo histórico.** Na fase 3 o Studio e o leitor partilhavam o volume de edições. A fase 4B substituiu esse modelo. Consultar o [guia de operação atual](docker.md).

**Aceitação.** Publicar A, editar B, parar o Studio e confirmar que o leitor continua a mostrar A. Publicar B, reverter e retirar uma localização. Confirmar que não há acesso pelos links anteriores. A ausência de exportação pública reduz a distribuição do projeto editável. Os elementos enviados ao navegador continuam visíveis para quem os recebe.

### Fase 4 · Imagens Docker, CI e release

O [CI](../.github/workflows/ci.yml) e a [release](../.github/workflows/release.yml) seguem `../WORKFLOW_ALIGNMENT.md`. Foram consultados `bookshelf`, `metro-motion` e `nox-wiki-codex`. A versão inicial usa npm, a branch `master` e duas imagens que arrancam separadamente e são lançadas em conjunto. Ver [guia de operação](docker.md) e [regras do publisher](../DEVELOPMENT.md#docker-e-ghcr).

- [x] Preservar pre-commit sobre o stage, verificação do commit antes do push, formatação e aprovação do commit de origem. Exigir os jobs de ambas as arquiteturas em [ci-config.json](../scripts/ci-config.json) e testar localmente a política de imagens em [dev-checks.json](../scripts/dev-checks.json).
- [x] Criar os alvos `public` e `studio` no [Dockerfile](../Dockerfile) para `linux/amd64` e `linux/arm64`. Limitar o contexto e os ficheiros copiados. O Viewer só recebe a aplicação de leitura e os recursos necessários.
- [x] Disponibilizar [compose.studio.yaml](../compose.studio.yaml) e [compose.public.yaml](../compose.public.yaml) para dois projetos no Yard, sem perfis nem IP obrigatório. O Studio em `0.0.0.0:4275` cria o volume de edições. O Viewer em `0.0.0.0:4276` monta-o como volume externo apenas para leitura. Verificar no importador do Yard as imagens locais e as referências ao GHCR.
- [x] Testar saúde, permissões, origens, prefixo, publicação explícita com dados fictícios, substituição de contentores, leitura com o Studio parado e recuperação de um backup para outro volume.
- [x] Integrar ambos os testes Docker no CI sem publicar. Configurar a release para verificar a origem, gerar os seis tarballs e o standalone e publicar as imagens `ghcr.io/mapherez/nox-map-public` e `ghcr.io/mapherez/nox-map-studio` com as referências exatas na GitHub Release. Sem publicação npm ou deploy automático.
- [x] Simular a release e verificar o bloqueio de origens sem aprovação, tags duplicadas, versões em conflito e a retoma de uma publicação parcial. Reservar `npm run release` para um pedido explícito, com árvore limpa e CI de origem válido.
- [ ] **Validação externa do modelo da fase 4B, só quando o autor a pedir.** Primeiro push da versão de código, confirmação dos checks no GitHub, primeira release e verificação dos acessos de leitura no GHCR. Testar também a configuração real do homelab.

**Aceitação.** No homelab, arrancar as imagens de uma versão escolhida com dados persistentes separados, importar um projeto, publicar e atualizar a imagem sem perder a edição. Ensaiar a recuperação de dados se uma migração impedir o regresso à versão anterior. Nenhuma alteração ao Cloudflare é necessária nesta entrega.

### Fase 4B. Separar o Engine das interfaces

**Progresso.** 6/6 no código local. A validação externa mantém-se separada e depende de um pedido explícito.

1. [x] **Inventariar os contratos atuais.** Documentado o [percurso completo de uma edição](architecture.md#percurso-de-uma-edição), as [dependências a separar](architecture.md#dependências-a-separar) e a [proposta v1](api.md#contratos-da-fase-4b) para autoria, leitura, módulo de browser e compatibilidade. O ponto 2 introduziu os prefixos e a obtenção de sessão.
2. [x] **Centralizar a persistência e as APIs.** O [modo Engine](api.md#modos-de-execução) reutiliza SQLite, revisões, publicação, arquivo e backups. O [modelo](../packages/engine/src/authoring/world.ts) e a cartografia já não dependem da interface do Studio. A leitura dos [recursos](../apps/server/maps.ts) está separada do HTML. A [passagem dos volumes e o regresso](architecture.md#mudança-de-modo-e-recuperação) estão planeados. O percurso em execução foi confirmado no ponto 6.
3. [x] **Distribuir o módulo do browser pelo Engine.** O [módulo v1](../apps/engine/map.ts) serve o motor, o renderer e os eventos. As ferramentas de [autoria](../apps/engine/authoring.ts) e o worker ficam na porta privada. O [carregador](../apps/standalone/src/load-module.ts) verifica a compatibilidade e permite voltar a tentar. A navegação e a seleção são locais.
4. [x] **Separar Studio e Public.** O Studio usa a API privada v1 e o Public lê o catálogo da API pública v1. O [Preview](../apps/standalone/src/studio/ReviewMap.svelte) usa o `snapshotId` esperado e confirma com o mesmo `ticket`. Cada alvo de serviço compila apenas a interface pedida. O Studio deixou de incluir a aplicação pública.
5. [x] **Separar a distribuição.** [Engine](../compose.engine.yaml), [Studio](../compose.studio.yaml) e [Public](../compose.public.yaml) têm Compose próprios para o Yard. Apenas o Engine monta os volumes. O [CI](../.github/workflows/ci.yml) seleciona os componentes afetados. As [releases](../DEVELOPMENT.md#releases-independentes) exigem aprovação de origem e promovem uma imagem por pedido.
6. [x] **Confirmar a interoperabilidade.** O [ensaio de publicação](../tests/production/publication.spec.ts) usa Northhaven de The Quiet Coast. Verificou edição privada, Preview, publicação dos mesmos ficheiros, leitura no Public com o Studio parado, leitura e seleção numa página independente com o módulo v1, substituição de edição, reversão e retirada. O Codex continua reservado à fase 7.

**Critério de conclusão.** Uma alteração visual do Studio deixa intactas as imagens do Public e do Engine. Uma correção compatível de zoom chega aos consumidores ao recarregar, mantendo as imagens das interfaces. Publicar ou retirar um mapa muda o que a API permite ler sem produzir qualquer release. O Preview não torna um rascunho acessível a leitores.

### Fase 5 · Interface e experiência do livro

- [ ] Prototipar a entrada com as opções Codex e Atlas, tema por universo, tipografia, iconografia e transições. Garantir que o acesso direto a uma vista dispensa a passagem pela entrada.
- [ ] Comparar painel direito e cartão contextual usando o mesmo caso de leitura. Testar perto das margens, com zoom, toque, teclado, nomes longos e viewport estreito. Reservar espaço para os controlos e preservar o ponto selecionado.
- [ ] Criar componentes partilhados de navegação, pesquisa, cartões, painéis e estados de carregamento. Medir a primeira interação, o tempo até aparecer o cartão e a fluidez da mudança de vista. Incluir foco visível e movimento reduzido.

**Aceitação.** Percorrer a experiência com dados de demonstração em desktop e telemóvel. Voltar ao mesmo texto e ao mesmo enquadramento do mapa, sem ecrã em branco ou perda de foco.

### Fase 6 · Cartografia e ferramentas avançadas

- [ ] Refinar o desenho de costa, rios, regiões e fronteiras. Separar geografia física, política e narrativa em camadas. Testar estilos de atlas, pergaminho e ilustração sem alterar os dados originais.
- [ ] Melhorar símbolos de lugares e suportar a importação de ícones próprios, com validação, tamanho, âncora, contraste, nível de zoom e alternativa quando falta o ficheiro.
- [ ] Avaliar resolução por zoom, mosaicos, geração de relevo e um protótipo 3D opcional. Medir a utilização de memória e a fluidez antes de escolher tecnologia. Conservar a experiência 2D e as coordenadas comuns.

**Aceitação.** O mesmo projeto deve manter locais, seleção, medidas, links e visibilidade ao mudar o estilo. Validar importação e publicação com ícones próprios e um dispositivo de capacidade limitada.

### Fase 7 · Integração nos dois sentidos

- [ ] Definir referências versionadas, APIs de leitura e navegação entre vistas sem importar aplicações de outros repositórios. Decidir onde vive a entrada central. Manter os dois produtos independentes.
- [ ] Ligar uma entidade de The Quiet Coast à página de exemplo. Pedir a página pelo contrato público, resolver aliases, confirmar o ID e apresentar um resumo. Expandir para a página no Codex preservando o estado do mapa para o regresso. Tratar conteúdo ausente, pedidos cancelados, erros e mudança rápida de seleção.
- [ ] Usar o módulo de mapa do Engine diretamente no Codex para um minimapa com câmara inicial, seleção, link de expansão e controlos mínimos. Criar um índice inverso de ligações públicas para que um artigo possa mostrar um ou vários locais.
- [ ] Escutar publicações do Codex e revalidar as referências visíveis. Após reconexão, comparar revisões. Separar cache pública e privada. Tratar renomeação, indisponibilidade, retirada de publicação e alterações de imagens sem reutilizar inadvertidamente informação privada.
- [ ] Verificar o percurso efetivo do vault do autor. Caso falte automatização, desenhar a atualização dos rascunhos no lado responsável pela sincronização e importação, com deteção de conflitos e repetição segura. Preservar a aprovação editorial. Confirmar o âmbito com o autor antes de alterar os outros repositórios.

**Aceitação.** Seguir uma alteração desde o Obsidian até à edição publicada do Codex e ver o cartão atualizar sem republicar a geografia. Fazer o percurso inverso pelo minimapa. Testar retorno, recarregamento, página renomeada, retirada e falha de rede. O Atlas isolado continua navegável.

### Fase 8 · História, viagens e spoilers

- [ ] Definir como um lugar mantém a identidade ao mudar de nome, fronteira ou estado noutra época. Separar versões editoriais de épocas fictícias.
- [ ] Modelar itinerários, personagens, capítulos e distâncias. Permitir selecionar livro ou capítulo para ver o mundo e o percurso conhecidos nessa altura.
- [ ] Aplicar as mesmas regras ao mapa, cartões, artigos, pesquisa, imagens e minimapas. Distinguir um filtro de leitura voluntário de conteúdo que nunca pode ser distribuído.

**Aceitação.** Uma viagem de três etapas deve revelar os locais na ordem escolhida e conservar a etapa ao alternar de vista. Uma referência para um capítulo posterior deve respeitar as regras acordadas para o leitor.

## Verificação

Os resultados seguintes são históricos e referem-se à base anterior à fase 4B. Os comandos são uma referência para o âmbito em causa. Uma revisão documental não requer builds, imagens ou testes da aplicação.

Na fase 4 passaram 63 testes unitários, 83 de browser, 19 de produção, 9 de formatação e 15 de CI e release. Há 5 exclusões de plataforma. O actionlint validou ambos os workflows. Um build limpo com versão fictícia gerou os seis tarballs e o Viewer. Os ensaios Docker correram em ARM64 nativo e AMD64 emulado. Confirmaram a leitura após parar o Studio e recriar o Viewer num projeto separado, bem como a recuperação da base após simular uma versão incompatível. Os arquivos temporários, entretanto removidos, foram relidos com `docker load` e verificados por SHA-256. Um registry descartável em loopback recebeu as imagens por arquivo OCI e permitiu verificar a promoção por digest, a repetição do processo e a recusa de outra revisão. O envio direto do Buildx para esse registry ficou limitado pela rede da VM do Docker Desktop. O importador local do Yard validou os dois ficheiros da raiz e os quatro YAML resolvidos por arquitetura sem exigir campos. O acesso ao GHCR e a instalação no homelab continuam por verificar.

Na fase 3, os [testes de publicação](../tests/publication.test.ts) cobrem a projeção de dados, igualdade dos rasters sem elementos privados, conflitos, falha de ativação, arquivo e recuperação. O [percurso de produção](../tests/production/publication.spec.ts) exercita Chromium, Firefox e WebKit com dados fictícios, compara os bytes revistos com os publicados, desliga o Studio e verifica URLs antigas, pesquisa, reversão e retirada. O Firefox e o WebKit requereram `referrerPolicy: "same-origin"` nos pedidos da API para preservar a origem das escritas. O servidor continua a recusar `Origin: null`.

Na fase 2 passaram 57 testes unitários, 83 de browser e 14 de produção, mais 9 de formatação e 9 de política de CI e release. Mantêm-se 5 exclusões de plataforma. Os [testes do armazenamento](../tests/studio-server.test.ts) cobrem transações, migrações, conflitos e backups. Os [testes do serviço compilado](../tests/production/private.spec.ts) exercitam o browser, reinício, importação, restauro, falha de escrita, dois separadores, ecrã estreito e controlo de acesso à API. Foi verificada a igualdade dos 22 elementos da cópia privada reexportada após o restauro. A abertura e exportação da biblioteca de trabalho foram também verificadas no Chromium, Firefox e WebKit.

Na fase 1 passaram 51 testes unitários, 83 de browser e 9 de produção, mais 9 de formatação e 9 de política de CI e release. As 5 exclusões de plataforma mantêm-se. Foram verificados o conteúdo dos seis pacotes, a separação de artefactos, a importação e reexportação integral do projeto privado e o funcionamento sem rede do HTML portátil.

O [plano de validação do motor](release-checklist.md) contém as referências de desempenho e os testes ainda necessários em dispositivos reais. Na sessão anterior do protótipo foram registados 51 testes unitários, 75 de browser e 6 de produção aprovados, com 5 exclusões de plataforma. Os seis pacotes foram verificados. O GeoPackage foi relido com GDAL e os 22 elementos preservados no regresso ao JSON. Falta a experiência manual no QGIS Desktop. Estes resultados históricos não validam alterações futuras.

### Comandos de referência

A partir de `nox-map-engine`, preparar o ambiente com `npm ci` numa instalação nova. Usar os browsers da versão de Playwright instalada. Na ausência desses browsers, consultar o [workflow de CI](../.github/workflows/ci.yml) para a instalação apropriada. A limpeza de uma instalação não deve remover trabalhos locais do autor.

```sh
npm run typecheck
npm run check:code
npm run format:check
npm run test:format
npm run test:release
npm test
npm run build
npm run verify:packages
npm run test:e2e
npm run test:production
npm run test:docker -- amd64
npm run test:docker -- arm64
```

`npm run test:release` testa a política. O comando de criação de uma release é outro. Ao migrar a interface, confirmar também a produção em subpasta, o comportamento em dispositivos móveis e o HTML privado a funcionar sem rede. Para alterações de desempenho usar `npm run benchmark` com as condições do ensaio registadas.

### Percurso mínimo para o homelab

| Ação                                                         | Resultado a demonstrar                                               |
| ------------------------------------------------------------ | -------------------------------------------------------------------- |
| Abrir o endereço público e inspecionar os recursos recebidos | Apenas o Viewer, as versões e os ficheiros públicos                  |
| Criar ou importar um mundo no Studio e editar a costa        | Gravação persistente, verificável após reiniciar                     |
| Publicar e depois alterar um local em privado                | O leitor conserva a edição publicada                                 |
| Parar o Studio e consultar um link direto                    | Mapa, pesquisa e seleção continuam disponíveis                       |
| Falhar uma publicação e restaurar uma cópia                  | Leitor coerente e projeto recuperável                                |
| Atualizar as imagens                                         | Versão da aplicação alterada sem publicação involuntária de conteúdo |

## Próxima sessão

### Próximo passo e decisões em aberto

- **Fase 5.** Começar pela navegação e pela experiência de leitura. Usar The Quiet Coast para comparar a entrada Codex/Atlas e a apresentação dos cartões. Preservar ligações diretas, posição, teclado e redução de movimento.
- Manter os limites da fase 4B. As interfaces carregam os módulos v1 do Engine e cada uma usa apenas a sua API. Não incorporar outra aplicação. Manter os modos estáticos e o HTML portátil.
- A integração local passou com dados descartáveis. Os ensaios de imagens no CI e a validação do Yard ficam para a distribuição. Não correr dois escritores sobre a mesma biblioteca.
- Na fase 5 escolher a posição dos cartões e a entrada central. Na fase 7 confirmar a sincronização do vault e a resolução de referências. Na fase 8 definir as regras de revelação por livro, capítulo e época.

### Texto para iniciar outro chat

> Trabalha em `nox-map-engine`. Lê o início deste roadmap, a [ADR 004](architecture.md#adr-004-map-engine-central-e-interfaces-independentes) e o último registo. O Engine serve a API privada, a pública e o renderer v1. Só ele monta os volumes. O Studio e o Public são interfaces independentes. Os pontos 1 a 6 da fase 4B estão implementados. A próxima etapa do produto é a fase 5. As imagens e a instalação no homelab ainda não foram validadas em execução. Não publicar nem fazer deploy sem pedido explícito. Para CI e distribuição consulta `DEVELOPMENT.md` e `../WORKFLOW_ALIGNMENT.md`. Usa The Quiet Coast para demonstrações e mantém os projetos do autor privados.

### Registo de continuidade

Cada linha descreve a decisão à data. A última entrada e a ADR 004 substituem as indicações anteriores de avançar diretamente para a fase 5.

| Data       | Trabalho realizado                                                                                                                                  | Evidência e pendências                                                                                                                                                | Próximo passo                                                                                                          |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| 26-12-2026 | Protótipo de cartografia, GIS, Studio e ficheiros portáteis já existentes. Roteiro e organização local dos artefactos.                              | Código do protótipo por integrar. Comparados o Admin, o Reader, o fluxo de importação e os workflows locais. O homelab permanece por validar.                         | Aguardar o OK do autor para começar a fase 1.                                                                          |
| 27-12-2026 | Fase 1 concluída no diretório de trabalho local. Duas aplicações Svelte sobre o mesmo motor.                                                        | 161 testes aprovados e 5 exclusões. Sem commits, release real, Docker ou alterações ao Codex.                                                                         | Fase 2. Começar por importar um projeto v1 numa base privada de teste e validar a reabertura após reiniciar.           |
| 27-12-2026 | Fase 2 concluída localmente. Biblioteca SQLite, API privada, versões, conflitos e backups. Cópia inicial privada em `.atlas-data/backups/initial/`. | 172 testes aprovados e 5 exclusões. Restauro verificado. Sem commits, deploy ou alterações ao Codex.                                                                  | Fase 3. Gerar uma pré-visualização pública a partir de uma revisão fixa, excluindo campos, recursos e locais privados. |
| 27-12-2026 | Fase 3 no diretório de trabalho local. Publicação seletiva, arquivo e leitor independente.                                                          | 181 testes aprovados e 5 exclusões de plataforma. Apenas testes com dados fictícios foram publicados localmente. Sem commits, deploy ou alterações ao Codex.          | Fase 4. Preparar imagens separadas e ensaiar os volumes e a rede em isolamento.                                        |
| 27-12-2026 | Fase 4 local. Imagens do Viewer e Studio para AMD64 e ARM64. CI, distribuição e recuperação.                                                        | 187 testes aprovados, 5 exclusões e dois ensaios Docker. Sem commit, release real, acesso ao homelab ou alterações ao Codex.                                          | Fase 5. Prototipar a entrada Codex e Atlas e o cartão de The Quiet Coast, com regresso ao mapa na mesma posição.       |
| 27-12-2026 | Correção da fase 4. Compose de distribuição e build local, perfil `studio` e exemplo de configuração.                                               | Testes de Compose aprovados para AMD64 e ARM64. Artefactos temporários entretanto removidos. Sem publicação ou deploy.                                                | Fase 5. Manter o Viewer como único serviço ativo por omissão.                                                          |
| 27-12-2026 | Fase 4 revista para o Yard. Dois projetos independentes, acesso LAN por omissão e edição por HTTP com IPv4 privado.                                 | 189 testes aprovados e 5 exclusões. Docker em AMD64 e ARM64 e importador do Yard verificados localmente. Sem release nem deploy.                                      | Para ensaiar no Yard seguir [o guia](docker.md). A fase 5 começa pela entrada Codex e Atlas com The Quiet Coast.       |
| 27-12-2026 | Decisão de arquitetura registada na ADR 004. As três imagens substituem o plano de duas imagens como objetivo.                                      | Apenas documentação. Implementação, CI e release ainda seguem o modelo anterior.                                                                                      | Fase 4B, ponto 1. Inventariar os contratos antes da migração.                                                          |
| 27-12-2026 | Removidas as aplicações de exemplo, o respetivo build, as validações específicas e as exportações locais.                                           | Biblioteca do Studio preservada. O âmbito de validação mudou desde os registos anteriores.                                                                            | Fase 4B, ponto 1. Inventariar os contratos.                                                                            |
| 27-12-2026 | Fase 4B, ponto 1. Inventário dos contratos e proposta v1 para os consumidores.                                                                      | Leitura do código local e revisão documental. Sem alterações à aplicação, testes, builds ou migração de dados.                                                        | Ponto 2. Separar a resolução de dados da entrega do frontend em `apps/reader/files.ts`.                                |
| 27-12-2026 | Fase 4B, ponto 2. Modelo e cartografia no Engine, dados separados do HTML e APIs privada e pública v1 num processo autónomo.                        | Verificação estática de tipos e lint. Sem build, testes funcionais, mudança dos volumes ou alterações ao Docker.                                                      | Ponto 3. Distribuir o módulo de browser pelo Engine.                                                                   |
| 27-12-2026 | Fase 4B, pontos 3 e 4. Módulos v1, interfaces ligadas às APIs, Preview próprio e compilação separada por interface.                                 | Tipos, lint e compilação das entradas de browser em memória. Sem build em disco, testes funcionais, Docker ou alteração dos dados.                                    |
| 27-12-2026 | Fase 4B, pontos 5 e 6. Três alvos, três Compose e CI e releases por componente.                                                                     | 19 verificações de release, Compose config, actionlint e ensaio dos três processos em Chromium com dados temporários. Sem imagens locais, push, publicação ou deploy. |

Ao terminar uma sessão, atualizar o ponto de situação no topo, marcar apenas as tarefas verificadas e acrescentar uma linha com a revisão ou alterações locais, testes executados, limitações, decisões novas e próxima ação concreta. Registar separadamente qualquer publicação real. Evitar credenciais, endereços privados e texto inédito do livro neste ficheiro.
