"""Fixed container entrypoint. Only the controller supplies mode and input."""

import base64
import json
import sys
from pathlib import Path

import httpx

ORIGIN = "http://127.0.0.1:8100"


def browser(actions):
    from playwright.sync_api import sync_playwright

    with sync_playwright() as driver:
        instance = driver.chromium.launch(args=["--disable-dev-shm-usage"])
        page = instance.new_page(service_workers="block", viewport={"width": 960, "height": 720})
        page.set_default_timeout(3500)
        page.route(
            "**/*",
            lambda route: route.continue_()
            if route.request.url.startswith(ORIGIN + "/")
            else route.abort(),
        )
        page.goto(ORIGIN)
        page.locator("#products button").first.wait_for()
        for action in actions:
            if action == "add":
                with page.expect_response(ORIGIN + "/cart/Field%20notebook") as event:
                    page.locator("#products button").first.click()
                assert event.value.status == 200
                page.locator("#bag button").first.wait_for()
            elif action in ("studio", "depot"):
                page.select_option("#destination", action)
            elif action == "checkout":
                with page.expect_response(
                    lambda response: response.url.startswith(ORIGIN + "/checkout/")
                ) as event:
                    page.click("#pay")
                page.wait_for_function("document.querySelector('#message').textContent !== 'Saved'")
                return {
                    "status": event.value.status,
                    "message": page.inner_text("#message")[:500],
                    "image": base64.b64encode(page.screenshot()).decode(),
                }
            elif action == "assert_ready":
                assert page.title() and page.locator("#pay").is_visible()
        return {
            "text": page.inner_text("body")[:2000],
            "image": base64.b64encode(page.screenshot()).decode(),
        }


def probe(data):
    with httpx.Client(base_url=ORIGIN, trust_env=False, timeout=2) as client:
        if "route" in data:
            response = client.request(data["method"], data["route"])
            return {"status": response.status_code, "body": response.text[:4096]}
        client.post("/reset").raise_for_status()
        if "actions" in data:
            return browser(data["actions"])
        if data["spec"] == "studio_checkout":
            client.post("/cart/Field%20notebook").raise_for_status()
            response = client.post("/checkout/studio")
            return {
                "status": response.status_code,
                "result": response.json(),
                "orders": client.get("/shop").json()["orders"],
            }
        if data["spec"] == "compact_reload":
            response = client.put("/preferences", json={"compact": True})
            return {
                "status": response.status_code,
                "saved": response.json(),
                "compact": client.get("/shop").json()["compact"],
            }
        response = client.get("/shop?maximum=12")
        return {
            "status": response.status_code,
            "names": [p["name"] for p in response.json()["products"]],
        }


def main():
    mode = sys.argv[1]
    if mode == "probe":
        print(json.dumps(probe(json.load(sys.stdin))))
        return
    root = Path("/tmp")
    (root / "shop.py").write_bytes(sys.stdin.buffer.read(64001))
    (root / "index.html").write_bytes(Path("/opt/index.html").read_bytes())
    sys.path.insert(0, str(root))
    if mode == "tests":
        import pytest

        sys.exit(pytest.main(["-q", "-p", "no:cacheprovider", "/opt/test_shop.py"]))
    if mode == "serve":
        import uvicorn

        uvicorn.run("shop:app", host="127.0.0.1", port=8100)


if __name__ == "__main__":
    main()
