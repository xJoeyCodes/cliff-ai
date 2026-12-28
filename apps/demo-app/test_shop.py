from fastapi.testclient import TestClient
from shop import app

client = TestClient(app)


def setup_function():
    client.post("/reset")


def test_search():
    assert len(client.get("/shop?q=NOTE&category=Paper").json()["products"]) == 2


def test_order():
    assert client.post("/checkout/depot").status_code == 409
    client.post("/cart/Desk tray")
    client.post("/cart/Desk tray")
    client.post("/cart/Desk tray?remove=true")
    assert client.post("/checkout/depot").json() == {"total": 32, "order": 1}
    assert client.get("/shop").json()["cart"] == []
