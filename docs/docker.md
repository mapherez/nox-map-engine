# Atlas no homelab com Docker Compose

## Três projetos no NoX Yard

Importa cada ficheiro da raiz como um projeto independente no mesmo host Docker. Arranca primeiro o Engine. A seguir, o Studio e o Public podem arrancar em qualquer ordem.

| Projeto | Compose                                       | Imagem no GHCR                    | Acesso                                   |
| ------- | --------------------------------------------- | --------------------------------- | ---------------------------------------- |
| Engine  | [compose.engine.yaml](../compose.engine.yaml) | `ghcr.io/mapherez/nox-map-engine` | Duas redes Docker, sem portas publicadas |
| Studio  | [compose.studio.yaml](../compose.studio.yaml) | `ghcr.io/mapherez/nox-map-studio` | `http://IP-DO-SERVIDOR:4275`             |
| Public  | [compose.public.yaml](../compose.public.yaml) | `ghcr.io/mapherez/nox-map-public` | `http://IP-DO-SERVIDOR:4276`             |

Os três ficheiros usam imagens já construídas e dispensam perfis, ficheiros adicionais e introdução do IP. Os nomes do GHCR só ficam disponíveis após a primeira [release de cada componente](../DEVELOPMENT.md#releases-independentes).

**O Studio não tem login.** As duas interfaces escutam em `0.0.0.0`. Restringe a 4275 à rede de confiança. Só o Public deve ter uma rota externa. Qualquer pessoa com acesso direto à interface privada pode editar.

### Escolher uma versão

O valor predefinido é `latest`. Para fixar uma versão, define `APP_IMAGE_TAG` em cada projeto separadamente, por exemplo `1.2.0`. Para fixar o digest de `nox-map-images.txt` ou usar uma imagem local, indica a referência completa em `ATLAS_ENGINE_IMAGE`, `ATLAS_STUDIO_IMAGE` ou `ATLAS_PUBLIC_IMAGE` no respetivo projeto. Estas variáveis prevalecem sobre a etiqueta. Para uma imagem carregada localmente, define também `ATLAS_PULL_POLICY=never`. Os pacotes privados requerem acesso de leitura no GHCR.

Para atualizar um componente, muda a referência apenas nesse projeto, faz **Pull** e **Recreate**. Uma atualização compatível do renderer requer apenas a imagem do Engine e o recarregamento da página. Mantém o projeto do Engine e as redes ao recriar o contentor. Se removeres o projeto, desliga primeiro as interfaces que usam as redes.

## Rede e persistência

O Engine cria as redes `nox-map-studio-api` e `nox-map-public-api`. Cada interface liga-se apenas à sua rede externa. O Engine escuta na interface de rede associada a cada nome DNS. O Studio encaminha pedidos privados para `atlas-engine-private:4175` e o Public encaminha leituras para `atlas-engine-public:4176`. O browser usa a origem da página. O Studio e o Public não montam volumes.

| Variável                                       | Projeto                      | Uso                                                                                                                                                                                   |
| ---------------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `STUDIO_PORT`                                  | Engine e Studio              | 4275. Se alterares o valor, usa o mesmo nos dois projetos para validação de origem.                                                                                                   |
| `PUBLIC_PORT`                                  | Public                       | 4276.                                                                                                                                                                                 |
| `STUDIO_BIND_IP`, `PUBLIC_BIND_IP`             | Respetiva interface          | Por omissão `0.0.0.0`. Remove valores antigos de loopback no Yard se quiseres acesso LAN.                                                                                             |
| `ATLAS_STUDIO_ORIGINS`                         | Engine                       | Origens exatas adicionais para DNS ou HTTPS, separadas por vírgula e sem caminhos. Preserva `Host` no proxy privado. IPv4 privado por HTTP na porta configurada funciona por omissão. |
| `ATLAS_BASE_PATH`                              | Public                       | Usa `/atlas/` se o proxy encaminhar esse prefixo. Se o remover, mantém `/`.                                                                                                           |
| `ATLAS_STUDIO_NETWORK`, `ATLAS_PUBLIC_NETWORK` | Engine e respetiva interface | Nomes opcionais das duas redes. Mantém as redes separadas.                                                                                                                            |
| `ATLAS_PRIVATE_VOLUME`                         | Engine                       | `nox-map-engine_private` em `/data/studio`. SQLite, revisões, importações, arquivos e backups.                                                                                        |
| `ATLAS_PUBLISHED_VOLUME`                       | Engine                       | `nox-map-engine_published` em `/data/published`. Catálogo e recursos ativos.                                                                                                          |

Os contentores usam UID e GID 1000, sistema de ficheiros de leitura e `/tmp` temporário. A biblioteca local `.atlas-data/` fica fora das imagens. Numa instalação nova os volumes começam vazios. Para reutilizar uma instalação anterior, confirma os nomes dos volumes com `docker volume ls`, guarda uma cópia e para o Studio antigo antes de arrancar o Engine. Mantém um único escritor.

## Verificar a publicação

1. Cria ou importa um mapa no Studio. Verifica a gravação, o [Preview e a publicação](studio.md#publicar-uma-edição).
2. Abre o Public. Confirma o mapa e consulta `/api/v1/public/maps/catalog.json` sob o prefixo do leitor. Os pedidos privados nesse endereço devem devolver 404.
3. Altera o rascunho e para o Studio. Recarrega o Public e confirma que a edição anterior continua visível.
4. Volta a arrancar o Studio, confirma a última revisão e retira a edição de demonstração. Confere o catálogo e um URL direto da edição retirada.

`GET /healthz` usa a raiz. Nas interfaces indica que o servidor HTTP está ativo. No Engine as duas sondas verificam SQLite e o catálogo público. Uma interface saudável pode apresentar um erro se o Engine estiver indisponível. Respeita `Cache-Control: no-store` e encaminha os pedidos públicos pelo Public para que o Engine verifique a edição ativa em cada leitura.

## Atualizar e recuperar

**Preserva os volumes.** Evita a opção de remoção dos volumes ao substituir contentores. Guarda as referências das imagens atuais, termina a edição e cria uma cópia antes da atualização. Os comandos seguintes assumem a pasta do projeto Engine criado pelo Yard, com o seu `compose.yml` e `.env`. Define `BACKUP_DIR` com o caminho da pasta privada onde queres guardar as cópias.

```sh
BACKUP="before-$(date -u +%Y%m%dT%H%M%SZ)"
docker compose exec -T engine node apps/server/dist/server.mjs backup "/data/studio/backups/$BACKUP"
mkdir -p "${BACKUP_DIR:?Define uma pasta privada para os backups}"
docker compose cp "engine:/data/studio/backups/$BACKUP" "$BACKUP_DIR/$BACKUP"
docker compose stop engine
```

Guarda a cópia também noutro disco privado. O backup inclui o arquivo privado das edições. Para preservar em separado o estado exato do catálogo ativo, copia também o volume publicado com o Engine parado. Atualiza as referências das imagens e repete os comandos de arranque da tua modalidade, mantendo os volumes. Verifica a saúde, o histórico de um mapa e a edição ativa antes de retomar a escrita.

Se a nova base for incompatível, para o Engine e conserva o volume original. Define `PREVIOUS_ENGINE_IMAGE` com a referência da imagem anterior. Usa o mesmo `BACKUP`, o nome efetivo do volume anterior em `SOURCE` e um volume novo e vazio.

```sh
SOURCE=nox-map-engine_private
RECOVERED="atlas-recovered-$BACKUP"
docker volume create "$RECOVERED"
docker run --rm --network none --read-only -v "$SOURCE:/source:ro" \
  -v "$RECOVERED:/data/studio" "$PREVIOUS_ENGINE_IMAGE" restore "/source/backups/$BACKUP" /data/studio
```

O restauro verifica o manifesto, a base e os ficheiros. No Yard, aponta o volume privado do Engine para o nome impresso por `docker volume create` e recria o serviço. Nos ficheiros da raiz podes definir `ATLAS_PRIVATE_VOLUME`. Confirma a biblioteca e o histórico antes de editar. O restauro mantém as edições públicas como estavam.

## Reproduzir o ensaio

Na raiz do projeto, `npm run test:docker -- amd64` e `npm run test:docker -- arm64` constroem e testam os três alvos com Docker Compose e Buildx. É necessário suporte para a arquitetura escolhida e Node 24 ou 26. Cada teste verifica os endereços de distribuição e usa portas temporárias em loopback, redes e volumes próprios para o ensaio.
