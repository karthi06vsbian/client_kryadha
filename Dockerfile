FROM node:22-bookworm-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates openssl && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
COPY backend/package.json backend/
COPY frontend/internal/package.json frontend/internal/
RUN npm ci --workspace=api --include=dev --ignore-scripts --no-audit --no-fund
COPY backend/ backend/
RUN DATABASE_URL=mysql://build:build@localhost:3306/build npm run generate -w api && npm run build -w api
ENV NODE_ENV=production HOST=0.0.0.0 FILE_STORAGE=/data/uploads
WORKDIR /app
CMD ["node", "backend/dist/server.js"]
