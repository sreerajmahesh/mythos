# ── Stage 1: build the React client ──
FROM node:24-alpine AS client
WORKDIR /app
COPY package*.json ./
RUN npm ci --ignore-scripts || npm install --ignore-scripts
COPY index.html vite.config.js ./
COPY src ./src
RUN npm run build

# ── Stage 2: runtime (API + static client) ──
FROM node:24-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production PORT=8080
COPY package*.json ./
RUN npm ci --omit=dev --ignore-scripts || npm install --omit=dev --ignore-scripts
COPY server ./server
COPY --from=client /app/dist ./dist
RUN mkdir -p data
VOLUME ["/app/data"]
EXPOSE 8080
CMD ["node", "server/src/index.js"]
