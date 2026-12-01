FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/package.json
COPY services/api/package.json services/api/package.json
COPY services/worker/package.json services/worker/package.json
RUN npm ci --workspace @routesphere/api --workspace @routesphere/worker --include-workspace-root=false
COPY services/api/prisma services/api/prisma
RUN npm --workspace @routesphere/api run db:generate
COPY services/worker services/worker
WORKDIR /app/services/worker
RUN npm run build
CMD ["npm","run","start"]
