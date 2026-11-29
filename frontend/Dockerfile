FROM node:20-alpine AS build

WORKDIR /app

COPY package*.json ./
RUN npm install

COPY . .
RUN npm run build

FROM nginx:alpine
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/templates/default.conf.template

ENV BACKEND_PORT=3001
ENV NGINX_ENVSUBST_FILTER=BACKEND_PORT

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
