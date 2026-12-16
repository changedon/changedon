FROM node:22-alpine
WORKDIR /app
COPY client/ ./
ENTRYPOINT ["node", "bin/changedon.mjs", "mcp"]
