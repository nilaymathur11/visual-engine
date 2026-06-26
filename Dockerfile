# Stage 1: Pruning workspace
FROM node:20-alpine AS pruner
RUN apk add --no-cache libc6-compat
RUN npm install -g pnpm
WORKDIR /app
RUN pnpm add -g turbo
COPY . .
RUN turbo prune @visualengine/provider-react --docker

# Stage 2: Install dependencies & compile
FROM node:20-alpine AS builder
RUN apk add --no-cache libc6-compat
RUN npm install -g pnpm
WORKDIR /app

# Copy pruned package descriptors
COPY --from=pruner /app/out/json/ .
COPY --from=pruner /app/out/pnpm-lock.yaml ./pnpm-lock.yaml
RUN pnpm install --frozen-lockfile

# Copy pruned sources and compile
COPY --from=pruner /app/out/full/ .
COPY turbo.json turbo.json
RUN pnpm build
