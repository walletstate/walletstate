# Built from the repository root (the web app imports ../design): docker build -f web/Dockerfile .
FROM --platform=$BUILDPLATFORM node:26-alpine AS build
WORKDIR /src/web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY design /src/design
COPY web ./
RUN npx ng build

FROM nginx:alpine
ARG VERSION=dev
LABEL org.opencontainers.image.source="https://github.com/walletstate/walletstate" \
      org.opencontainers.image.licenses="AGPL-3.0-only" \
      org.opencontainers.image.version="$VERSION"
COPY LICENSE THIRD_PARTY_NOTICES.md /usr/share/doc/walletstate/
COPY --from=build /src/web/dist/web/3rdpartylicenses.txt /usr/share/doc/walletstate/
COPY web/nginx/default.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /src/web/dist/web/browser /usr/share/nginx/html
# The API server the SPA talks to through /api on its own origin.
ENV API_UPSTREAM=http://server:8081
EXPOSE 80
HEALTHCHECK --interval=10s --timeout=3s CMD wget -qO /dev/null http://127.0.0.1/ || exit 1
