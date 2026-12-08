# @modelcontextprotocol/server-filesystem (official, version pinned in package.json), plus one patch:
# write_file takes content_base64 for byte-exact binary writes (upstream #4394
# was declined as out of scope for the reference server). Nothing else changes:
# path checks and the symlink-safe writer are upstream's.
FROM node:24-alpine@sha256:c20202e30389495313c0525dea9595a486ff2b09dda6bdf40bf95706e2498a54 AS build
WORKDIR /app
COPY package.json package-lock.json ./
# lockfile pins every package by integrity hash; no install scripts run
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund
COPY binary-write.patch ./
# fails the build if upstream's code no longer matches the patch
RUN apk add --no-cache patch && cd node_modules/@modelcontextprotocol/server-filesystem && patch -p1 --forward < /app/binary-write.patch && rm /app/binary-write.patch

FROM node:24-alpine@sha256:c20202e30389495313c0525dea9595a486ff2b09dda6bdf40bf95706e2498a54
LABEL org.opencontainers.image.source=https://github.com/veithio/filesystem-mcp-server
WORKDIR /app
COPY --from=build --chown=root:root /app/node_modules ./node_modules
USER node
ENV HOST=0.0.0.0 PORT=3001
EXPOSE 3001
ENTRYPOINT ["node", "/app/node_modules/@modelcontextprotocol/server-filesystem/dist/index.js", "--transport", "streamable-http"]
