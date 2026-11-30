FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1
ENV PIP_NO_CACHE_DIR=1
ENV OMP_NUM_THREADS=1
ENV OPENBLAS_NUM_THREADS=1

RUN apt-get update && \
    apt-get install -y --no-install-recommends libgomp1 && \
    rm -rf /var/lib/apt/lists/*

WORKDIR /srv

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY app.py rag_core.py knowledge_import.py ./
COPY rag_lab ./rag_lab
# Pontos de montagem dos volumes (SQLite e cache do modelo); sem eles a imagem sozinha não sobe.
RUN mkdir -p /data /models

CMD ["uvicorn", "app:app", "--host", "127.0.0.1", "--port", "8091", "--workers", "1"]
