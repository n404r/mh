FROM node:24-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN --mount=type=secret,id=ca if [ -f /run/secrets/ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/ca; fi; npm ci --no-audit
COPY --chown=node:node . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build && chown -R node:node .next
USER node
CMD ["npm","start"]
