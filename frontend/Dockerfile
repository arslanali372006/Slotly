# Production image for the Slotly front-end: build with Node, serve with nginx.
#   docker build -t slotly-web ./frontend
#   docker run -p 3000:80 -e AUTH_URL=/api/auth -e BOOKING_URL=/api/booking -e BILLING_URL=/api/billing slotly-web
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
# Build-time fallbacks only. The real addresses are injected at start-up through /config.js.
ENV VITE_AUTH_URL=http://localhost:8001 \
    VITE_BOOKING_URL=http://localhost:8002 \
    VITE_BILLING_URL=http://localhost:8003
RUN npm run build

FROM nginx:1.27-alpine
ENV AUTH_UPSTREAM=auth:8000 \
    BOOKING_UPSTREAM=booking:8000 \
    BILLING_UPSTREAM=billing:8000 \
    AUTH_URL=/api/auth \
    BOOKING_URL=/api/booking \
    BILLING_URL=/api/billing
COPY docker/default.conf.template /etc/nginx/templates/default.conf.template
COPY docker/slotly-proxy.conf /etc/nginx/slotly-proxy.conf
COPY docker/slotly-headers.conf /etc/nginx/slotly-headers.conf
COPY docker/40-config.sh /docker-entrypoint.d/40-config.sh
COPY --from=build /app/dist /usr/share/nginx/html
RUN chmod +x /docker-entrypoint.d/40-config.sh
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s --retries=3 CMD wget -qO- http://127.0.0.1/health || exit 1
