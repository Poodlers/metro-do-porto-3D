FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY --from=build /app/dist dist
COPY src src
COPY data/osm data/osm
# Timetables are kept here; mount a volume to keep them between versions.
RUN mkdir -p data/cache && chown node:node data/cache
USER node
ENV PORT=8080
EXPOSE 8080
CMD ["node", "--import", "tsx", "src/server/index.ts", "--public"]
