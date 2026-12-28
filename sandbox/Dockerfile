FROM python:3.13.5-slim
WORKDIR /fixture
COPY apps/demo-app/ ./
USER 65534:65534
ENTRYPOINT ["python", "-EBs", "-m", "unittest", "discover", "-s", "/fixture"]