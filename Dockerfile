FROM node:24-bookworm-slim
WORKDIR /srv
COPY core/routing.ts core/
COPY server/routes.mjs server/
COPY package.json ./
USER node
CMD ["node","server/routes.mjs"]
