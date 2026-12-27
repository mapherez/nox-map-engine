# Desenvolvimento, CI e release

O push de código seleciona os componentes afetados. A [release](#releases-independentes) de cada imagem é um pedido explícito. Publicar conteúdo no Studio é uma operação de dados.

## Uso

```sh
npm run hooks:install
# Após integrar o código em master e obter aprovação do CI
npm run release
# Exemplo de um único pedido com componente e versão
npm run release -- studio 1.2.0
```

O comando interativo pede o componente e a versão. Exige árvore limpa, branch `master`, origem sincronizada e tag livre. Envia atomicamente o commit de metadados e a tag anotada. Se o push falhar depois do commit, inspeciona o commit e a tag locais antes de repetir o push atómico.

## Hooks e verificações locais

Os hooks ficam ativos com `npm run hooks:install` e são reinstalados no prepare npm. Os frontends com instalação separada também fazem a instalação quando os scripts da raiz estão presentes. Os builds de distribuição sem esses scripts saltam esta configuração.

- Antes do commit: formatação automática do conteúdo preparado para commit, com Vite+ e os formatadores nativos; as correções entram automaticamente no stage. NoteX mantém as verificações SCSS; voice usa Ruff; PC Configurator usa as regras migradas para Vite+ e preserva os testes impactados.
- Antes do push: `npm run prepush`, com as verificações próprias da stack. Um push composto apenas pelo pedido de release é reconhecido e deixa a aprovação para o GitHub, sem repetir os checks locais.
- `npm run check`: `node scripts/git-hooks.mjs check`.
- `NOX_SKIP_HOOKS=1` permite desativar os hooks num processo local; a aprovação obrigatória no GitHub continua ativa.

## CI e distribuição

[CI](.github/workflows/ci.yml) · [Release](.github/workflows/release.yml)

O [plano de CI](scripts/ci-policy.mjs) compara todo o intervalo do push ou a base do pull request. Um primeiro push, uma base indisponível, um ficheiro desconhecido ou um arranque manual selecionam os três componentes. Alterações apenas à documentação mantêm a formatação e a verificação das políticas.

`Formatting` usa o mesmo formatador dos hooks. Para código, inclui os checks comuns de tipos e lint. A matriz `Verify` seleciona builds e testes de browser. O Engine valida também os seis pacotes. Quando os três componentes mudam, o build completo corre uma vez e a suite de produção inclui [The Quiet Coast](tests/production/publication.spec.ts) com os três processos e uma página independente. Os jobs Docker verificam as imagens selecionadas em AMD64 e ARM64. O ensaio conjunto inclui publicação, substituição de contentores, cópia, recuperação e retirada.

### Docker e GHCR

No Yard, instala [Engine](compose.engine.yaml), [Studio](compose.studio.yaml) e [Public](compose.public.yaml) como projetos separados. Consulta [rede, volumes e recuperação](docs/docker.md). O [Dockerfile](Dockerfile) fixa a base Linux pelo digest. Cada alvo executa o seu próprio build. As interfaces recebem apenas os seus recursos Svelte e o servidor HTTP que encaminha os pedidos para o Engine. Só o Engine inclui Sharp, módulos do mapa e acesso aos dados.

## Releases independentes

| Comando de exemplo                | Tag anotada     | Imagem em `ghcr.io/mapherez/` | Artefactos adicionais                                                 |
| --------------------------------- | --------------- | ----------------------------- | --------------------------------------------------------------------- |
| `npm run release -- engine 1.2.0` | `engine-v1.2.0` | `nox-map-engine`              | Seis pacotes npm                                                      |
| `npm run release -- studio 1.3.0` | `studio-v1.3.0` | `nox-map-studio`              | Apenas os ficheiros comuns da release                                 |
| `npm run release -- public 1.0.1` | `public-v1.0.1` | `nox-map-public`              | Arquivo standalone com os mapas de demonstração e o módulo de leitura |

Cada GitHub Release inclui o Compose respetivo, o exemplo de configuração e a referência por digest. As versões das interfaces estão em `package.json` no campo `atlasVersions`. A versão do Engine acompanha as versões dos pacotes, as referências internas e o lockfile, de acordo com [ci-config.json](scripts/ci-config.json).

O workflow confirma a tag, o commit e os campos de versão permitidos. Exige um push aprovado de `master` no repositório, com o job do componente, ambas as arquiteturas, formatação, política e aprovação final. Releases consecutivas podem partilhar a aprovação da mesma origem após validação de cada tag. Se um push mais recente só alterou outros componentes, procura uma aprovação anterior na linha do primeiro pai, até 100 commits e 100 execuções. A procura para quando muda um ficheiro que afeta a imagem pedida. Uma aprovação em falta ou inválida bloqueia a publicação.

O [publisher](scripts/release-images.mjs) cria apenas o alvo escolhido para Linux AMD64 e ARM64. Confirma ambas as plataformas e promove o digest de `sha-<commit>` para a versão. Só versões estáveis atualizam o `latest` dessa imagem. Se falhar antes da GitHub Release, repetir o workflow da tag permite reutilizar o mesmo digest. Uma versão que aponte para outro digest bloqueia a promoção.

| Alteração                                                         | CI a selecionar                    | Imagem a lançar, se solicitado                 |
| ----------------------------------------------------------------- | ---------------------------------- | ---------------------------------------------- |
| CSS ou ferramentas exclusivas do Studio                           | Studio                             | Atlas Studio                                   |
| Menus ou estilos exclusivos do Public                             | Public                             | Atlas Public                                   |
| Zoom, renderer, terreno ou persistência com contratos compatíveis | Engine e compatibilidade relevante | Map Engine                                     |
| Contrato ou dependência que afeta vários componentes              | Componentes afetados               | Cada componente alterado, no seu próprio ciclo |
| Criar, editar, publicar ou retirar um mapa                        | Operação da aplicação              | Nenhuma                                        |

Determinar o impacto pelas dependências efetivas, incluindo contratos e configuração comum. Um teste de integração entre dois componentes não implica lançar duas imagens. Uma correção compatível do motor deve chegar ao browser sem recompilar as interfaces. Quando um contrato mudar de forma incompatível, manter uma via de migração para os consumidores instalados e coordenar a retirada da versão antiga.

## Vite+ e formatação

Vite+ 1.6.0 para dev, testes e API de build, preservando os seis pacotes, declarações, CSS, CLI e standalone. O Playwright cobre Chromium, Firefox, WebKit, perfis móveis e o build servido em subpasta.

- Formatar: `npm run format`.
- Verificar formato/lint/tipos JS/TS: `npm run check:code`.
- O hook formata o stage com Vite+ e as ferramentas nativas, incluindo CSS/SCSS e Go; push e CI verificam a mesma configuração.
- Oxfmt usa espaços, LF e `insertFinalNewline: true`. Ficheiros gerados, dependências e outputs ficam excluídos.
- A configuração VS Code na pasta `.` recomenda o Vite Plus Extension Pack e ativa formatação ao guardar. Instalar a extensão recomendada permite usar essa integração; os hooks funcionam pela CLI.
- Go/Rust/Python continuam com as ferramentas próprias onde se aplicam.

Os checks bloqueiam erros e problemas de formatação. Alguns projetos têm avisos de lint em código anterior, mantidos visíveis sem alterar silenciosamente o comportamento da aplicação. Documentação: [Vite+](https://viteplus.dev/guide/) · [Hooks](https://viteplus.dev/guide/commit-hooks).

## Automatic formatting

`npm run format` formats all tracked source and text files. `npm run format:check`
checks the same files with the same configuration, without changing them.
The pre-commit hook formats staged contents and updates the index automatically,
including native languages. Unstaged edits stay unstaged; overlapping edits cause
an explicit error before any file or index change. Push reads the committed blobs (uncommitted fixes cannot mask an invalid commit).
Source CI verifies the same formatting; the push hook never rewrites an existing commit.

Vite+ formats JS/TS, JSX/TSX, CSS/SCSS/Less, HTML, JSON, YAML, TOML, Markdown and
Svelte where used. Go uses gofmt and go mod edit -fmt, Rust uses rustfmt, Python uses pinned Ruff via
uv, Prisma uses its CLI, and complementary formatters cover shell/Dockerfile,
PowerShell, SQL, XML/SVG and nginx configuration. Other UTF-8 text receives LF,
trailing-space cleanup and a final newline (Makefile tabs are preserved).
Install Node dependencies before committing, plus Go/Rust/uv for the native
languages present in the repository. Missing formatters fail with an error.

Binary assets, vendored code, licenses, machine-generated lockfiles and historical
SQL migrations are preserved. The exact immutable migration list is documented
in `format-policy.json` next to the formatter; new migration files are formatted.
Generated source must be formatted by its generator. Formatting options are shared
between Vite+ and the hooks through `format-options.json`. For standalone frontend
builds this JSON lives inside frontend/web and format-policy.json selects its path.
