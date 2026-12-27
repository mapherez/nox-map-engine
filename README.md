# NoX Map Engine

**Bring your maps to life.**

NoX Map Engine is an open-source, reusable mapping engine for building interactive, explorable maps in web applications.

From fictional worlds and illustrated landscapes to geographic maps and custom spatial interfaces, NoX Map Engine provides the tools to display, navigate, and interact with map-based content without building an entire mapping system from scratch.

It combines high-performance rendering, interactive entities, customizable layers, flexible data sources, and a standalone viewer — all built around a modular, application-independent architecture.

**Interactive maps · Custom worlds · Modular architecture · Framework-independent · Open source**

---

## What is NoX Map Engine?

Not every map represents the real world.

Some maps describe imaginary continents, buildings, game worlds, fictional cities, or entirely custom environments. Others require real-world coordinates, geographic information, and conventional map tiles.

NoX Map Engine is designed to support both.

Instead of forcing every application into a specific mapping platform or data model, it provides a reusable foundation for displaying and interacting with spatial content.

You provide the map, its entities, and their associated information. NoX Map Engine handles rendering, navigation, interactions, selection, and map state.

The engine can be embedded into an existing application or used through its included standalone viewer, **NoX Atlas**.

## What can you build?

NoX Map Engine is designed for projects where locations and spatial relationships are an important part of the experience.

| Use case                    | Examples                                                                          |
| --------------------------- | --------------------------------------------------------------------------------- |
| **Fantasy worlds**          | Interactive continents, kingdoms, settlements, landmarks, and points of interest. |
| **Game maps**               | Explorable game worlds with locations, regions, and contextual information.       |
| **Knowledge bases**         | Maps connected to articles, documents, characters, or other structured content.   |
| **Geographic applications** | Real-world locations, coordinate-based markers, and geographic overlays.          |
| **Interactive diagrams**    | Building plans, facility layouts, campuses, and custom spatial interfaces.        |
| **Embedded experiences**    | Mapping interfaces integrated into websites, applications, and WebViews.          |

The engine does not impose domain-specific concepts such as kingdoms, cities, quests, or buildings.

Those belong to the application using it.

## Features

### Interactive map navigation

Explore maps using familiar navigation controls.

- Pan by dragging the map.
- Zoom using the mouse wheel, touch gestures, or navigation controls.
- Navigate with keyboard interactions.
- Fit the map to its boundaries.
- Center the view on specific entities.
- Navigate programmatically using the engine API.
- Convert between map coordinates and screen positions.

The engine supports both mouse and touch interactions, with configurable gesture behavior for embedded or standalone experiences.

### Local and geographic maps

NoX Map Engine supports two coordinate models.

**Local coordinates**

Designed for illustrated maps, fantasy worlds, diagrams, floor plans, and environments where conventional geographic coordinates are unnecessary.

Local maps use a configurable coordinate system with an origin, dimensions, and scale.

This makes it possible to define locations directly within your map's own coordinate space.

**Geographic coordinates**

Designed for real-world mapping.

Geographic maps use WGS84 longitude and latitude coordinates, with support for conventional XYZ map tiles using Web Mercator.

Both models share the same engine API for navigation, entities, layers, and interactions.

### Large map support

Explore detailed maps without requiring the browser to load an entire high-resolution image at once.

NoX Map Engine supports raster tile pyramids, dividing large map images into smaller tiles at multiple resolution levels.

As users navigate, the renderer loads the relevant tiles for the current view.

This approach helps manage rendering and memory requirements for large maps.

Supported raster sources include:

- Regular image sources for smaller maps.
- Multiresolution raster tile pyramids.
- Geographic XYZ tile sources.

An included command-line utility can prepare large raster images for use with the engine.

### Interactive entities

Maps become more useful when their contents can be explored.

NoX Map Engine supports interactive entities with their own identities, geometries, styles, and associated information.

Entities can represent anything from a single location to an entire region.

Supported geometries include:

- **Points** — Individual locations, markers, or landmarks.
- **LineStrings and MultiLineStrings** — Rivers, paths, roads and journeys with measurable lengths.
- **Polygons** — Areas, territories, regions, and boundaries.
- **MultiPolygons** — Entities composed of multiple distinct areas.

Each entity can contain:

- A unique identifier.
- A label and description.
- Custom metadata.
- Styling information.
- References to related content.

Users can interact with entities directly on the map.

The engine supports hover feedback, selection, focus, and programmatic access to entity data.

### Layers and visual customization

Organize map content into independent layers.

Layers control how different types of information are displayed and allow applications to present complex maps without merging everything into a single visual surface.

Features include:

- Raster and vector layers.
- Configurable layer ordering.
- Layer visibility controls.
- Layer opacity.
- Zoom-dependent visibility.
- Custom visual styles.
- Entity-specific hover and selection styles.

Styling supports fills, strokes, icons, labels, sizes, and other visual properties.

Applications can also provide style callbacks to customize how entities are presented.

### Marker clustering

Dense maps can contain thousands of markers.

NoX Map Engine includes configurable clustering to group nearby markers and reduce visual clutter.

Clusters respond to the current map view and support interaction with their contained entities.

Applications can inspect cluster members and decide how to present or navigate them.

### Contextual information and content references

Entities can carry information beyond their position on the map.

For example, a city might reference a wiki article, a landmark might reference an image gallery, or a building might reference an application-specific record.

NoX Map Engine exposes these connections through structured content references.

```json id="oo0vep"
{
  "id": "ancient-city",
  "layerId": "locations",
  "label": "The Ancient City",
  "description": "A forgotten settlement beyond the mountains.",
  "geometry": {
    "type": "Point",
    "coordinates": [420, 275]
  },
  "metadata": {
    "category": "settlement",
    "region": "Northern Highlands"
  },
  "contentRefs": [
    {
      "type": "document",
      "ref": "locations/ancient-city",
      "title": "Read more"
    }
  ]
}
```

The engine reports content activation events but does not decide how application-specific references should be opened.

Your application can connect these events to a wiki, database, navigation system, or another service.

This keeps the mapping engine independent from the content systems built around it.

### Deep links and shareable views

NoX Map Engine supports serializing and restoring map navigation state.

A saved view can include:

- Map identity.
- Snapshot identity.
- Camera position and zoom.
- Selected entity.
- Layer visibility.

This makes it possible to share a link that opens a particular map at a specific location.

The standalone viewer integrates this behavior with browser history, allowing users to navigate backward and forward between supported map states.

Applications embedding the engine can implement their own URL and routing behavior using the same state serialization API.

### Dynamic entity management

Applications can change map content during a session.

The engine provides operations to:

- Add entities.
- Update existing entities.
- Remove entities.
- Show or hide layers.
- Change layer opacity.
- Select or clear selected entities.
- Navigate to individual locations.

Changes are reflected in the active map without requiring the entire application to reload.

These changes are **session-local**. Persistence is managed by the application or data source, not by the engine itself.

### Flexible data sources

NoX Map Engine separates map rendering from data retrieval.

Its `MapDataSource` interface defines how maps, snapshots, and assets are obtained.

The included static HTTP provider can load map data from ordinary JSON files and assets served over HTTP.

Applications can implement custom providers for:

- Remote APIs.
- Private content services.
- Application backends.
- Custom storage systems.
- Versioned map collections.

Authentication and transport details remain the responsibility of the provider.

This architecture allows different applications to reuse the same mapping engine without changing its rendering or interaction logic.

### Framework-independent integration

NoX Map Engine can be used inside a regular web page or integrated into applications built with modern frontend frameworks.

The engine manages its own rendering lifecycle and exposes a typed API for application integration.

### Performance-conscious rendering

The engine is designed to handle map navigation and interaction with large datasets.

Its rendering architecture includes:

- Raster tile loading and asset management.
- Vector rendering for markers, lines and polygons.
- Spatial indexing for entity interaction.
- Marker clustering.
- Label decluttering.
- Batched entity updates.
- Separate selection and hover presentation.
- Cleanup of listeners, observers, and renderer resources.

The repository includes a benchmark scenario with:

| Benchmark dataset      | Size                  |
| ---------------------- | --------------------- |
| Map coordinate space   | 50,000 × 50,000 units |
| Markers                | 10,000                |
| Polygons               | 1,000                 |
| Total polygon vertices | 101,000               |

Automated benchmarks and browser tests are available.

These measurements provide a development baseline, not a guarantee of identical performance across hardware, browsers, and real-world datasets.

---

## NoX Atlas — Standalone viewer

NoX Map Engine includes **NoX Atlas**, a standalone web viewer built using the engine itself.

It provides a ready-to-use interface for exploring maps without first developing a custom frontend.

### Explore your maps

NoX Atlas includes:

- A map selector for switching between available maps.
- An interactive map viewport.
- A sidebar with available layers.
- Visibility controls for individual layers.
- A searchable list of map entities.
- Entity selection and contextual details.
- Navigation and zoom controls.
- A scale bar and distance measurements with intermediate stops, point snapping and undo.
- Coordinate and map information.
- Shareable links to the current view.

### Included demonstration maps

The repository includes three sample maps.

| Map                 | Description                                                                                                 |
| ------------------- | ----------------------------------------------------------------------------------------------------------- |
| **Emerald Coast**   | An illustrated map demonstrating local coordinates, custom entities, layers, and interactions.              |
| **The Quiet Coast** | A fictional region with an editable GeoPackage, shaded relief, waterways, roads, settlements and a journey. |
| **Lisbon**          | A geographic map demonstrating real-world coordinates and XYZ map tiles.                                    |

Both fictional maps run using local assets. In **The Quiet Coast**, select **Lantern Trail** to inspect the 73.11 km route. Hide **Journeys** to reveal the road underneath. Choose **Measure** and click the towns to plan your own trip. **Done** clears the sketch.

The geographic demonstration uses OpenStreetMap tiles and requires network access.

NoX Atlas can also be configured to load your own map catalog.

---

## Getting started

### Requirements

To run the project locally:

- Node.js 24 LTS
- npm 11

### Run NoX Atlas

Clone the repository:

```bash id="wjm3s5"
git clone https://github.com/mapherez/nox-map-engine.git
```

This downloads the project into a new local directory without modifying your existing applications.

Enter the project directory:

```bash id="4v3x71"
cd nox-map-engine
```

Install the project's dependencies:

```bash id="94sc4v"
npm ci
```

This installs the versions recorded in `package-lock.json`. It does not start the application.

Start the development viewer:

```bash id="o4ywkp"
npm run dev
```

This starts the local Vite development server.

Open:

**<http://127.0.0.1:5173>**

The included map catalog is loaded automatically.

You can switch between the demonstration maps, navigate, interact with entities, and explore the available layers.

### Run the Viewer and Studio

After `npm run build`, start the three processes in separate terminals. The default npm configuration listens on loopback.

| Command                | Purpose                                                                                            |
| ---------------------- | -------------------------------------------------------------------------------------------------- |
| `npm run engine:serve` | Private API on 4175, public API on 4176, versioned browser modules, SQLite and published editions. |
| `npm run studio:ui`    | [Studio](http://127.0.0.1:4275/) for editing, preview and publication.                             |
| `npm run public:ui`    | [Public](http://127.0.0.1:4276/) for readers.                                                      |

For a single service, use `build:engine`, `build:studio` or `build:public`. The two UIs fetch their modules from the Engine. The full local build also supports the file editor on 4174 (`preview:studio`) and sample atlas on 4173 (`preview:public`).

### Run the Engine APIs without a UI

Run only `npm run engine:serve`. Both root pages return 404. See [API contracts](docs/api.md#contratos-da-fase-4b) for endpoints, sessions and the JavaScript module.

The full build retains `studio:serve` and `atlas:serve` for the older local layout. Stop the Engine before using that pair. Both modes use the same ports and project library.

### Docker Compose

Create three NoX Yard projects on the same host. Start [Engine](compose.engine.yaml) first, then [Studio](compose.studio.yaml) and [Public](compose.public.yaml). Engine owns both volumes and provides a separate Docker network for each UI. The UI ports bind to `0.0.0.0` on 4275 and 4276. **Studio has no user login.** Keep it on a trusted LAN. Only Public should be externally accessible.

The [Compose guide](docs/docker.md) covers configuration and recovery. Each [release](DEVELOPMENT.md#releases-independentes) publishes one component. The deployment files require the corresponding images to be available.

## Draw a world in Map Studio

Start the Engine and Studio UI and open [Map Studio](http://127.0.0.1:4275/). Use **Import** for a private copy of an existing `.atlas.json` or **New** for an editable island. Use **Terrain & water** to reshape the coast and **Add feature** to draw mountain ranges, forest, desert, rivers, roads or towns. **Physical** and **Elevation** use the same local terrain model.

**Apply** saves a revision to `.atlas-data/database/atlas.sqlite`. Check for **Saved · v…** before closing. **Library** groups maps by world and offers version recovery. **Export JSON** includes private notes. **Map PNG** exports the entire map as an image. Use `npm run studio:backup` to back up the library, then see the [Studio guide](docs/studio.md) for recovery, portable HTML and QGIS exchange.

The [development editor](http://127.0.0.1:5173/studio.html) under `npm run dev`, the static preview and portable HTML use **Open** and **Save project**. Changes in those modes stay in the tab until downloaded.

## Publish a reviewed edition locally

Start the three processes above. Open **Publish** on a saved map in Studio, choose a public title and select the geography to reveal. **Label & text** sets reader-facing text independently of author notes. **Preview** renders the candidate edition in Studio’s own review panel. Review the changes, then use **Publish edition** to make it available on port 4276. Publish only content that readers may keep.

The reader starts with an empty catalog. It works while Studio is offline. **Publish → Editions** lets you review an archived edition for rollback or withdraw the current map. See the [Studio guide](docs/studio.md) for volume boundaries, retention, backups and URL invalidation.

## Use your own maps

NoX Map Engine supports custom map collections through a structured catalog and map manifests.

You can import local vector data from QGIS, prepare a raster image with the CLI or provide an existing compatible map dataset.

### Import a region from QGIS

After building the packages, replace the two input paths with your GeoPackage and its import configuration.

```bash
npm run prepare-map -- import-gis /path/to/region.gpkg \
  --config /path/to/region.json --out apps/standalone/previews/coast-01
npm run dev
```

Open [the local preview](http://127.0.0.1:5173/?preview=coast-01). Use a new output directory for each export. Previews are excluded from Git and the production build.

The CLI reads 2D layers in one planar grid or a single local FeatureCollection. The JSON file defines the extent, scale, public fields, styles and optional background. The browser only needs the exported catalog and assets. See the [QGIS authoring guide](docs/qgis.md) for a worked example in Portuguese.

### Prepare a large image

The CLI converts a raster image into a map-ready tile pyramid.

For example:

```bash id="f486c3"
npm run prepare-map -- prepare ./world-map.png --out ./my-world --map-id my-world --title "My World"
```

This reads `world-map.png`, generates the required tiles and supporting files, and creates a new `my-world` directory.

It does not overwrite an existing output directory.

The generated structure includes:

```text id="wb48bn"
my-world/
├── catalog.json
├── map.json
├── entities.json
├── thumbnail.png
└── tiles/
    └── {z}/{x}/{y}.png
```

The generated `entities.json` starts empty, ready for map entities to be added using the supported data format.

Additional CLI options allow you to configure the map scale, snapshot identity, output format, and initial view.

See [Data Format](docs/data-format.md) for supported map definitions, coordinates, layers, and entities.

### Load a custom catalog

The standalone viewer reads its configuration from:

`apps/standalone/public/config.json`

Example:

```json id="f85umg"
{
  "provider": "static-http",
  "catalogUrl": "./maps/catalog.json",
  "gestures": "exclusive"
}
```

To use your own collection, serve the generated files over HTTP and configure `catalogUrl` to point to the corresponding catalog.

The catalog can contain multiple maps, each with its own snapshots and supporting assets.

The standalone viewer requires an HTTP server; opening the built application directly with `file://` is not supported.

---

## Integrating NoX Map Engine

NoX Map Engine is also available as a collection of reusable TypeScript packages within the repository.

### Basic example

After building the local packages and making them available to your application, create a map engine instance:

```typescript id="q42rby"
import { createMapEngine } from "@nox-map/engine";
import { StaticHttpDataSource } from "@nox-map/data-source-static";
import "@nox-map/engine/style.css";

const engine = createMapEngine({
  container: document.querySelector<HTMLElement>("#map")!,
  dataSource: new StaticHttpDataSource({
    catalogUrl: "/maps/catalog.json",
  }),
  gestures: "cooperative",
});

const unsubscribe = engine.on("selectionchange", ({ entity }) => {
  if (!entity) return;

  console.log("Selected:", entity.label);
  console.log("Metadata:", entity.metadata);
  console.log("Content:", entity.contentRefs);
});

await engine.loadMap("my-world");

// Navigate to a position.
engine.setView({
  center: [500, 400],
  zoom: 1,
});

// Save the current view state.
const viewState = engine.serializeViewState();

// Clean up when the component is removed.
unsubscribe();
engine.destroy();
```

The target container must have defined dimensions.

The engine does not create an application router, change the browser URL, or persist edited map data automatically.

Those responsibilities remain with the host application.

### Engine API

The public API provides methods for navigation, inspection, interaction, and session updates.

| Method                 | Purpose                                  |
| ---------------------- | ---------------------------------------- |
| `loadMap()`            | Load a map and its snapshot.             |
| `getState()`           | Get the current engine state.            |
| `getMap()`             | Read the active map definition.          |
| `getEntities()`        | Retrieve map entities.                   |
| `setView()`            | Change the camera position and zoom.     |
| `fitBounds()`          | Fit the map or a defined area into view. |
| `focusEntity()`        | Navigate to an entity.                   |
| `selectEntity()`       | Select an entity.                        |
| `pick()`               | Find entities at a screen position.      |
| `setLayerVisibility()` | Show or hide a layer.                    |
| `setLayerOpacity()`    | Change a layer's opacity.                |
| `upsertEntities()`     | Add or update session entities.          |
| `removeEntities()`     | Remove session entities.                 |
| `serializeViewState()` | Create a shareable navigation state.     |
| `applyViewState()`     | Restore a saved navigation state.        |
| `destroy()`            | Release engine resources.                |

The engine also exposes typed events for map changes, selection, navigation, entity updates, loading, errors, and other interactions.

For the complete API, see [API Documentation](docs/api.md).

## Architecture

### Atlas service and clients

The [architecture decision](docs/architecture.md#adr-004-map-engine-central-e-interfaces-independentes) puts persistence, publication, the public and private APIs, and delivery of the browser renderer in **Map Engine**. **Atlas Studio** and **Atlas Public** each have their own Svelte interface. Both load the v1 map module at runtime. Codex and other applications can use the data API directly or mount a map inside their own interface without embedding either Atlas application.

Studio reviews a candidate edition in its own [map panel](apps/standalone/src/studio/ReviewMap.svelte). It can run with Public offline. Publishing activates the files that were reviewed. The Engine supplies the [browser modules](docs/api.md#módulo-de-browser-e-compatibilidade). The interfaces have independent builds and release tags.

### Current library packages

NoX Map Engine uses a modular package architecture.

| Package                        | Responsibility                                                                        |
| ------------------------------ | ------------------------------------------------------------------------------------- |
| `@nox-map/core`                | Shared types, validation, coordinates, GeoJSON support, and view-state serialization. |
| `@nox-map/engine`              | Map lifecycle, application state, events, and high-level operations.                  |
| `@nox-map/renderer-openlayers` | Rendering, navigation, picking, and spatial visualization.                            |
| `@nox-map/data-source-static`  | Static HTTP and in-memory data providers.                                             |
| `@nox-map/controls`            | Optional navigation controls, tooltips, and entity details.                           |
| `@nox-map/cli`                 | Local GIS import, raster preparation and tile generation.                             |

The architecture separates three responsibilities:

**Data** — Where map definitions, entities, and assets come from.

**Engine** — How map state, navigation, selection, and interactions are coordinated.

**Rendering** — How maps and entities are visually presented.

The current renderer uses OpenLayers, but the engine exposes a renderer interface so alternative implementations can be developed without changing the public application-facing API.

NoX Map Engine does not require a dedicated backend for static map collections.

## Testing and validation

The repository includes automated tests covering:

- Map data and schema validation.
- Coordinate transformations.
- Rendering and entity interactions.
- Marker clustering, line and polygon picking, and distance measurement.
- Data source behavior.
- Navigation and view-state restoration.
- Responsive and touch interactions.
- Accessibility checks.
- Resource cleanup.
- Production builds and package exports.

Browser tests cover Chromium, Firefox, WebKit, and an emulated mobile environment.

The project also provides performance benchmarks for large synthetic map datasets.

**Current release status.** The three-component deployment is implemented locally. Its first GitHub CI and release are pending. Final physical-device testing and production performance validation remain pending.

See [Release Validation](docs/release-checklist.md) for the remaining acceptance requirements.

## Current scope and future integrations

The map engine is reusable across applications. Map Studio is a local authoring tool built with the engine.

The current version provides interactive viewing, custom data sources, navigation, entity operations, and integration APIs.

The following capabilities are not included in the current release:

- User authentication and automated deployment of the Studio and reader.
- Real-time synchronization between clients.
- Turn-by-turn routing or pathfinding.
- Complete offline asset management.
- Arbitrary GIS formats and coordinate systems.

### NoX Sync

A dedicated NoX Sync data source adapter is planned for a future phase.

The existing provider architecture is designed to allow external integrations without introducing NoX Sync-specific assumptions into the core mapping engine.

NoX Sync connectivity is **not yet implemented** in this repository.

---

## Documentation

Technical documentation is available in the `docs/` directory.

- [Architecture](docs/architecture.md) — Design decisions, internal boundaries, and rendering architecture.
- [Atlas and Codex roadmap](docs/atlas-codex-roadmap.md) — Project decisions, implementation phases, and handover notes in Portuguese.
- [API and Providers](docs/api.md) — Engine API, events, view states, and custom data sources.
- [Data Format](docs/data-format.md) — Map manifests, coordinate systems, assets, entities, and styles.
- [Release Validation](docs/release-checklist.md) — Automated tests, performance benchmarks, and outstanding validation.

## Project status

NoX Map Engine is currently at version **0.1.0**.

The core mapping functionality, standalone viewer, Studio, raster preparation CLI, and automated test infrastructure are implemented.

The project is undergoing final validation for its initial release, including performance and compatibility testing on physical devices.

---

**NoX Map Engine** — Build worlds. Connect places. Explore everything.

Developed by [Mapherez](https://github.com/mapherez).
