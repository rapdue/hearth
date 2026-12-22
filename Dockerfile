# The UI: a static SvelteKit build.
FROM node:24-alpine AS web
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

# The server: Node with node-pty (built from source on Alpine, hence the compilers).
FROM node:24-alpine
RUN apk add --no-cache git bash curl python3 make g++
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY server.js pty-sessions.js cli-versions.js win-path.js store.js instance.js hosts.js containers.js paths.js agent-hooks.js agent-folder.js clone.js ./
COPY --from=web /web/build ./web/build
EXPOSE 4455
ENV HOST=0.0.0.0 PORT=4455 HEARTH_DATA=/data
VOLUME /data
CMD ["node", "server.js"]
