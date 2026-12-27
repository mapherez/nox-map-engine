# Keep the base identical between the approved source build and the later version tag.
ARG NODE_IMAGE=node:24-bookworm-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202

FROM --platform=$BUILDPLATFORM ${NODE_IMAGE} AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/standalone/package.json apps/standalone/
COPY packages/cli/package.json packages/cli/
COPY packages/controls/package.json packages/controls/
COPY packages/core/package.json packages/core/
COPY packages/data-source-static/package.json packages/data-source-static/
COPY packages/engine/package.json packages/engine/
COPY packages/renderer-openlayers/package.json packages/renderer-openlayers/
RUN npm ci --include=optional --ignore-scripts --no-audit --no-fund
COPY tsconfig.json ./
COPY scripts/ scripts/
COPY packages/ packages/
COPY apps/ apps/

FROM build AS build-engine
RUN node scripts/build.mjs --services --engine

FROM build AS build-studio
RUN node scripts/build.mjs --services --studio

FROM build AS build-public
RUN node scripts/build.mjs --services --public

# Only the Engine uses Sharp. Install for the target Linux architecture.
FROM ${NODE_IMAGE} AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --workspaces=false --omit=dev --include=optional --ignore-scripts --no-audit --no-fund && node -e "require('sharp')"

FROM ${NODE_IMAGE} AS runtime
WORKDIR /app
ENV NODE_ENV=production ATLAS_BIND_HOST=0.0.0.0

FROM runtime AS engine
RUN install -d -o node -g node -m 700 /data/studio /data/published
ENV ATLAS_DATA_DIR=/data/studio ATLAS_PUBLISHED_DIR=/data/published ATLAS_STUDIO_PORT=4175 ATLAS_VIEWER_PORT=4176
COPY --from=dependencies /app/node_modules/ node_modules/
COPY --from=build-engine /app/apps/engine/dist/ apps/engine/dist/
COPY --from=build-engine /app/apps/server/dist/server.mjs apps/server/dist/
USER node
EXPOSE 4175 4176
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 CMD ["node", "-e", "const http=require('node:http'),e=process.env;for(const [host,port] of [[e.ATLAS_PRIVATE_HOST,e.ATLAS_STUDIO_PORT],[e.ATLAS_PUBLIC_HOST,e.ATLAS_VIEWER_PORT]])http.get({host:host||'127.0.0.1',port,path:'/healthz',headers:{host:'localhost:'+port}},r=>{if(r.statusCode!==204)process.exit(1);r.resume()})"]
ENTRYPOINT ["node", "apps/server/dist/server.mjs"]
CMD ["engine"]

FROM runtime AS studio
ENV ATLAS_UI_PORT=4175 ATLAS_ENGINE_URL=http://atlas-engine-private:4175
COPY --from=build-studio /app/apps/standalone/host/dist/studio.mjs ui.mjs
COPY --from=build-studio /app/apps/standalone/dist-studio/ apps/standalone/dist-studio/
USER node
EXPOSE 4175
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 CMD ["node", "-e", "fetch('http://127.0.0.1:'+process.env.ATLAS_UI_PORT+'/healthz').then(r=>process.exit(r.ok?0:1))"]
ENTRYPOINT ["node", "ui.mjs"]

FROM runtime AS public
ENV ATLAS_UI_PORT=4176 ATLAS_ENGINE_URL=http://atlas-engine-public:4176
COPY --from=build-public /app/apps/standalone/host/dist/public.mjs ui.mjs
COPY --from=build-public /app/apps/standalone/dist/ apps/standalone/dist/
USER node
EXPOSE 4176
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 CMD ["node", "-e", "fetch('http://127.0.0.1:'+process.env.ATLAS_UI_PORT+'/healthz').then(r=>process.exit(r.ok?0:1))"]
ENTRYPOINT ["node", "ui.mjs"]
