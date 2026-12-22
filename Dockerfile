FROM node:24.22.1-alpine@sha256:06d7adf3e0ef61a13f1d28682726366f97a15aa1888c934d3ecec86c33918b53 AS node

FROM node AS relay
WORKDIR /relay
COPY relay/package*.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --omit=dev --ignore-scripts --no-audit --no-fund
COPY relay/server.mjs ./
USER node
EXPOSE 8081
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --start-interval=2s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8081/live/health || exit 1
ENTRYPOINT ["node", "--max-old-space-size=64", "server.mjs"]

FROM node AS build
WORKDIR /studio
COPY package*.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --ignore-scripts --no-audit --no-fund
COPY scripts/*.mjs scripts/
COPY src/pack/geometry.ts src/pack/
COPY fixtures fixtures/
RUN --mount=type=cache,target=/studio/.cache npm run prepare:assets
COPY index.html tsconfig.json vite.config.ts ./
COPY studio studio/
COPY legal legal/
COPY public public/
COPY src src/
RUN ./node_modules/.bin/tsc --noEmit && ./node_modules/.bin/vite build

FROM nginx:1.30-alpine@sha256:f0727776f9401cbf050049551a438f4a5343b007220b14c9432af54a0bb9a849
COPY deploy/nginx.conf /etc/nginx/nginx.conf
COPY --from=build /studio/dist /srv/studio/
USER 101:101
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --start-interval=2s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/index.html || exit 1
ENTRYPOINT ["nginx", "-g", "daemon off;"]
