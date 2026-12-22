FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
# SQLite y esbuild incluyen binarios para Linux. Evita la compilación nativa en la VPS.
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY frontend ./frontend
COPY public ./public
RUN npm run build && npm prune --ignore-scripts --omit=dev --no-audit --no-fund

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production MANA_DB_PATH=/data/moke.db PORT=3000 HOST=0.0.0.0
RUN mkdir /data && chown node:node /data
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/public ./public
COPY backend ./backend
COPY package.json ./
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 CMD node -e "fetch('http://127.0.0.1:3000/api/v1/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node","backend/server.js"]
