# One image for every process: the monolith, each microservice, the gateway.
# docker-compose.yml picks the process with `command`.
#
#   docker build -f 05-redis-and-service-sync/docker/Dockerfile -t irctc-junction .

# 1. Build the website
FROM node:22-alpine AS web
WORKDIR /app/01-frontend-and-ui
COPY 01-frontend-and-ui/package.json 01-frontend-and-ui/package-lock.json ./
RUN npm ci
COPY 01-frontend-and-ui/ ./
RUN npm run build

# 2. Runtime: server dependencies and the backend folders
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY backend ./backend
# The forecast service writes retrained models here.
COPY --chown=node:node 02-forecasting-model ./02-forecasting-model
COPY 03-monolith-and-microservices ./03-monolith-and-microservices
COPY 04-reservation-quota-seat-allotment ./04-reservation-quota-seat-allotment
COPY 05-redis-and-service-sync ./05-redis-and-service-sync
COPY 06-er-diagram-and-database/src ./06-er-diagram-and-database/src
COPY 06-er-diagram-and-database/schema ./06-er-diagram-and-database/schema
COPY 07-payment-gateway ./07-payment-gateway
COPY --from=web /app/01-frontend-and-ui/dist ./01-frontend-and-ui/dist
# Mount point of the service-data volume; a new volume inherits this owner.
RUN mkdir -p /data && chown node:node /data
# The monolith's data file (each microservice sets its own file under MICRO_DATA_DIR).
ENV DB_FILE=/data/db.json
USER node
EXPOSE 5050
CMD ["node", "03-monolith-and-microservices/monolith/server.js"]
