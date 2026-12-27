# Node 22 LTS, as the backend image and CI: Node 20 left support in April 2026.
FROM node:22-alpine AS builder

WORKDIR /app

ARG VITE_API_URL
ARG VITE_ENABLE_DEMO_MODE=false

ENV VITE_API_URL=$VITE_API_URL
ENV VITE_ENABLE_DEMO_MODE=$VITE_ENABLE_DEMO_MODE

COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run build

FROM nginx:1.27-alpine

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/dist /usr/share/nginx/html

# An API on another host than the web has to be named in the page's security policy (nginx.conf), or the browser
# refuses every call to it. With the usual /api there is nothing to add.
ARG VITE_API_URL
RUN origin="$(echo "$VITE_API_URL" | sed -nE 's#^(https?://[^/]+).*#\1#p')"; \
  [ -z "$origin" ] || sed -i "s#connect-src 'self'#connect-src 'self' $origin#" /etc/nginx/conf.d/default.conf

EXPOSE 3001

# 127.0.0.1, not localhost: nginx.conf binds IPv4 only and `localhost` resolves
# to ::1 first here, which is refused.
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=5 \
  CMD wget -qO- http://127.0.0.1:3001/ >/dev/null || exit 1

CMD ["nginx", "-g", "daemon off;"]
