# One image for every service. The service is chosen at run time:
#   docker run -e ... image uvicorn services.booking.main:app --host 0.0.0.0 --port 8000
#   docker run -e ... image python -m services.notification.worker
FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1
WORKDIR /app
COPY requirements.txt .
RUN pip install -r requirements.txt
COPY common ./common
COPY services ./services
COPY migrations ./migrations
COPY scripts ./scripts
COPY alembic.ini .
RUN useradd --system --uid 10001 app
USER app
EXPOSE 8000
CMD ["uvicorn", "services.booking.main:app", "--host", "0.0.0.0", "--port", "8000"]
