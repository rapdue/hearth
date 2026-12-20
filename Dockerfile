FROM node:24-alpine
RUN apk add --no-cache git bash python3 make g++
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY server.js pty-sessions.js index.html console.html hljs.js hljs.css xterm.js xterm.css xterm-fit.js i18n.js settings-sync.js store.js instance.js hosts.js containers.js paths.js analytics.html ./
EXPOSE 4455
ENV HOST=0.0.0.0 PORT=4455 HEARTH_DATA=/data
VOLUME /data
CMD ["node", "server.js"]
