import sys

import httpx

base = sys.argv[1]


def check(client, name):
    product = "Field notebook"
    if name == "budget":
        matches = client.get("/shop", params={"maximum": 12}).json()["products"]
        assert any(p["name"] == product for p in matches), matches
    elif name == "layout":
        client.put("/preferences", json={"compact": True}).raise_for_status()
        assert client.get("/shop").json()["compact"] is True
    else:
        client.post("/cart/" + product).raise_for_status()
        response = client.post("/checkout/studio")
        assert response.status_code == 200, response.text


with httpx.Client(base_url=base, trust_env=False) as client:
    failures = []
    for case in ["delivery", "budget", "layout"]:
        client.post("/reset").raise_for_status()
        try:
            check(client, case)
            print(case, "PASS")
        except AssertionError as error:
            failures.append(case)
            print(case, "FAIL", error)
    client.post("/reset").raise_for_status()
    sys.exit(bool(failures))
