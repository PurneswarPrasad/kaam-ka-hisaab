# Stage 1: build the Expo app for the web.
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
# Same origin: the server below serves both the app and /api
ENV EXPO_PUBLIC_API_URL=""
RUN npx expo export --platform web --output-dir web-dist

# Stage 2: one small zero-dependency Node server for the app + optional /api.
FROM node:24-alpine
WORKDIR /srv
COPY server/index.mjs server/package.json ./
COPY --from=build /app/web-dist ./public
ENV PORT=8080 STATIC_DIR=/srv/public NODE_ENV=production
EXPOSE 8080
USER node
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://localhost:8080/api/health || exit 1
CMD ["node", "index.mjs"]
