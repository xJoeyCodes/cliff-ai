FROM python:3.13.5-slim
WORKDIR /opt
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt playwright==1.56.0 && PLAYWRIGHT_BROWSERS_PATH=/opt/browser python -m playwright install --with-deps chromium --only-shell
ENV PLAYWRIGHT_BROWSERS_PATH=/opt/browser HOME=/tmp PYTHONDONTWRITEBYTECODE=1
COPY index.html test_shop.py ./
COPY worker.py .
USER 65534:65534
ENTRYPOINT ["python","-B","/opt/worker.py"]