import logging
from pathlib import Path
from threading import Lock

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

app = FastAPI()
lock = Lock()
products = [
    {"name": name, "category": category, "price": price}
    for name, category, price in [
        ("Field notebook", "Paper", 12),
        ("Grid notebook", "Paper", 18),
        ("Brass pen", "Tools", 24),
        ("Desk tray", "Tools", 32),
    ]
]
addresses = [
    {"id": "studio", "postalCode": "2000"},
    {"id": "depot", "postal_code": "8001"},
]


def seed():
    return {"cart": [], "compact": False, "orders": 0}


state = seed()


@app.get("/")
def home():
    return FileResponse(Path(__file__).with_name("index.html"))


@app.get("/shop")
def shop(q: str = "", category: str = "", maximum: int = 100):
    with lock:
        return {
            **state,
            "addresses": addresses,
            "products": [
                item
                for item in products
                if q.strip().lower() in item["name"].lower()
                and category in ("", item["category"])
                and item["price"] < maximum
            ],
        }


@app.post("/reset")
def reset():
    with lock:
        state.update(seed())
    return {"ok": True}


@app.post("/cart/{name}")
def cart(name: str, remove: bool = False):
    with lock:
        items = state["cart"]
        if remove and any(item["name"] == name for item in items):
            items.remove(next(item for item in items if item["name"] == name))
        elif not remove and len(items) < 50:
            items.append(next((p for p in products if p["name"] == name), None) or invalid())
        else:
            raise HTTPException(409, "Cart limit or missing item")


def invalid():
    raise HTTPException(404, "Unknown product")


class Preferences(BaseModel):
    compact: bool = Field(serialization_alias="compactView")


@app.put("/preferences")
def preferences(settings: Preferences):
    with lock:
        state.update(settings.model_dump(by_alias=True))
    return settings


@app.post("/checkout/{destination}")
def checkout(destination: str):
    with lock:
        if not state["cart"]:
            raise HTTPException(409, "Your bag is empty")
        address = next((a for a in addresses if a["id"] == destination), {})
        if not address.get("postal_code", "").isdigit():
            logging.warning("Delivery validation failed")
            raise HTTPException(422, "Enter a valid postal code")
        total = sum(item["price"] for item in state["cart"])
        state["cart"].clear()
        state["orders"] += 1
        logging.info("Simulated order completed")
        return {"total": total, "order": state["orders"]}
