FROM node:22-bookworm-slim
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY src ./src
COPY bin ./bin
COPY --from=shard cloud-shard.mjs ./cloud-shard.mjs
RUN mkdir -p /work && chown node:node /work
USER node
CMD ["node", "/app/cloud-shard.mjs"]
