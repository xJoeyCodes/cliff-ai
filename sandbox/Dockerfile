FROM python:3.13.5-slim
WORKDIR /fixture
COPY apps/demo-app/demo.py apps/demo-app/test_demo.py ./
USER 65534:65534
ENTRYPOINT ["python", "-EBs", "-m", "unittest", "discover", "-s", "/fixture"]