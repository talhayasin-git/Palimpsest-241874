FROM node:22-bookworm-slim AS build
WORKDIR /opt/palimpsest
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build && npm test && npm prune --omit=dev
FROM node:22-bookworm-slim
WORKDIR /opt/palimpsest
# This runtime executes node directly. Keep build tooling in the builder.
RUN rm -rf /usr/local/lib/node_modules/npm && rm -f /usr/local/bin/npm /usr/local/bin/npx
COPY --from=build /opt/palimpsest/node_modules node_modules
COPY --from=build /opt/palimpsest/dist dist
COPY --from=build /opt/palimpsest/public public
COPY data data
ARG RELEASE_ID=local
ENV HOST=0.0.0.0 RELEASE_ID=$RELEASE_ID
LABEL org.opencontainers.image.revision=$RELEASE_ID
USER node
EXPOSE 3000
CMD ["node","dist/main.js"]
