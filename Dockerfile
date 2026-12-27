FROM node:22-alpine

# Required by Baileys / HTTPS connections on minimal Alpine images
RUN apk add --no-cache git ca-certificates

WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm install --no-audit --no-fund --legacy-peer-deps

COPY . .
RUN npm run build && mkdir -p /app/data

ENV NODE_ENV=production
ENV PORT=3000
# Keep Node memory safely within SnapDeploy 512MB RAM limit
ENV NODE_OPTIONS="--max-old-space-size=384"

EXPOSE 3000

HEALTHCHECK --interval=60s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://localhost:3000/health || exit 1

CMD ["npm", "start"]
