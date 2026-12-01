FROM node:22-alpine AS base
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/package.json
COPY services/api/package.json services/api/package.json
COPY services/worker/package.json services/worker/package.json
RUN npm ci --workspace @routesphere/web --include-workspace-root=false
COPY apps/web apps/web
WORKDIR /app/apps/web
RUN npm run build
ENV PORT=3010 HOSTNAME=0.0.0.0
ENV API_INTERNAL_URL=http://api:4010
EXPOSE 3010
CMD ["npm","run","start","--","-p","3010"]
