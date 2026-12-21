FROM node:24-bookworm-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202 AS tools
WORKDIR /opt/evaluators/cart
ENV PLAYWRIGHT_BROWSERS_PATH=/opt/browsers
COPY evaluators/cart/package.json evaluators/cart/pnpm-lock.yaml ./
RUN npm install --global pnpm@12.21.0 \
 && pnpm install --frozen-lockfile --ignore-scripts \
 && pnpm exec playwright-core install --with-deps --only-shell chromium \
 && rm -r /var/lib/apt/lists/*

COPY fixtures/cart/index.html fixtures/cart/main.ts /opt/fixtures/cart/
COPY evaluators/cart/*.ts evaluators/cart/tsconfig.json ./
ENV HOME=/tmp E2E_TELEMETRY_DISABLED=1
USER node
