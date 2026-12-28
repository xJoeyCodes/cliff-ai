FROM python:3.13.5-slim
WORKDIR /shop
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY shop.py index.html test_shop.py ./
USER 65534:65534
CMD ["python","-B","-m","uvicorn","shop:app","--host","0.0.0.0","--port","8100"]