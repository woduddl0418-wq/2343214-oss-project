# ---- deps: 운영 의존성만 설치 ----
FROM node:26-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force

# ---- runtime ----
FROM node:26-alpine AS runtime
ARG APP_VERSION=dev
ENV NODE_ENV=production \
    PORT=3000 \
    APP_VERSION=${APP_VERSION} \
    DATA_FILE=/app/data/tasks.json \
    EVENTS_FILE=/app/data/events.jsonl
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY src ./src
COPY public ./public
COPY config ./config
RUN mkdir -p /app/data && chown -R node:node /app/data
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/healthz || exit 1
LABEL org.opencontainers.image.source="https://github.com/woduddl0418-wq/2343214-oss-project" \
      org.opencontainers.image.description="StudyFlow - 대학생 과제 관리 웹서비스"
CMD ["node", "src/server.js"]
