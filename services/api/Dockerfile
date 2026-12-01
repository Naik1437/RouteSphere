FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/package.json
COPY services/api/package.json services/api/package.json
COPY services/worker/package.json services/worker/package.json
RUN npm ci --workspace @routesphere/api --include-workspace-root=false
COPY docs/openapi.yaml docs/openapi.yaml
COPY services/api services/api
WORKDIR /app/services/api
RUN npm run db:generate && npm run build
WORKDIR /app/services/api
EXPOSE 4010
CMD ["node","dist/server.js"]
