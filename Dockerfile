# syntax=docker/dockerfile:1.4

####################################################################################################
## Build Packages

FROM node:24-alpine AS builder
WORKDIR /directus

ENV NODE_OPTIONS=--max-old-space-size=8192

COPY package.json .
RUN corepack enable && corepack prepare pnpm@8.3.1 --activate

COPY pnpm-lock.yaml .
COPY patches/ patches/
RUN pnpm fetch --engine-strict=false
COPY . .
RUN pnpm install --recursive --offline --frozen-lockfile --engine-strict=false

RUN : \
	&& npm_config_workspace_concurrency=1 pnpm run build \
	&& pnpm --filter directus deploy --prod dist \
	&& rm -rf dist/node_modules/.pnpm/*esbuild* \
	&& cd dist \
	&& pnpm pack \
	&& tar -zxvf *.tgz package/package.json \
	&& mv package/package.json package.json \
	&& rm -r *.tgz package \
	&& mkdir -p database extensions uploads \
	;

####################################################################################################
## Create Production Image

FROM node:24-alpine AS runtime

USER node

WORKDIR /directus

EXPOSE 8055

ENV \
	DB_CLIENT="sqlite3" \
	DB_FILENAME="/directus/database/database.sqlite" \
	EXTENSIONS_PATH="/directus/extensions" \
	STORAGE_LOCAL_ROOT="/directus/uploads" \
	NODE_ENV="production" \
	NPM_CONFIG_UPDATE_NOTIFIER="false"

COPY --from=builder --chown=node:node /directus/dist .

CMD : \
	&& node /directus/cli.js bootstrap \
	&& node /directus/cli.js start \
	;
