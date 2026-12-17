# Stage 1: install dependencies. The compiler tools are here in case the SQLite driver
# has to be built from source (no ready-made binary for this platform); they are not kept in the final image.
FROM node:22-slim AS deps
WORKDIR /app
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 make g++ \
 && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# Stage 2: the app itself.
FROM node:22-slim
ENV NODE_ENV=production
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package.json package-lock.json ./
COPY src ./src
COPY public ./public
COPY scripts ./scripts
# Builds src/data/attack-enterprise.json from MITRE's published data if the source does not include it.
RUN node scripts/ensure-attack-data.js
RUN mkdir -p /app/data && chown -R node:node /app/data
USER node
ENV PORT=3000 SQLITE_PATH=/app/data/labplaybook.sqlite
EXPOSE 3000
VOLUME ["/app/data"]
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://localhost:'+process.env.PORT+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "src/server.js"]
