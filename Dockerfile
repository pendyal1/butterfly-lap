FROM node:22-slim AS frontend
WORKDIR /build
COPY package*.json ./
RUN npm ci --ignore-scripts
COPY static ./static
RUN npm run build
FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app ./app
COPY data ./data
COPY --from=frontend /build/static ./static
RUN useradd --uid 10001 --create-home appuser
USER 10001
ENV PORT=8080 PYTHONUNBUFFERED=1
EXPOSE 8080
CMD ["python", "-m", "app.server"]
