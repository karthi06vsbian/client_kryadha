FROM node:22-bookworm-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1 VITE_API_BASE_URL=/api/client NGINX_PROXY=1
COPY package*.json ./
COPY backend/package.json backend/
COPY frontend/internal/package*.json frontend/internal/
COPY frontend/main/package*.json frontend/main/
COPY frontend/client-portal/package*.json frontend/client-portal/
RUN npm ci --include=dev --no-audit --no-fund
COPY scripts scripts
COPY frontend frontend
RUN npm run site && npm run build -w web

FROM node:22-bookworm-slim
WORKDIR /app/frontend/internal
ENV NEXT_TELEMETRY_DISABLED=1 NODE_ENV=production NGINX_PROXY=1
COPY --from=build --chown=node:node /app/frontend/internal/.next/standalone /app
COPY --from=build /app/frontend/internal/public ./public
COPY --from=build /app/frontend/internal/.next/static ./.next/static
USER node
CMD ["sh","-c","HOSTNAME=0.0.0.0 PORT=3101 exec node server.js"]
