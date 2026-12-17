FROM node:24-alpine
WORKDIR /w
COPY . .
RUN corepack enable && corepack prepare pnpm@8.3.1 --activate && pnpm install --lockfile-only --engine-strict=false 2>&1 | tail -3
