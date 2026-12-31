"""Mercury's portal has no access to the engineering record."""

from fastapi.testclient import TestClient

from test_backend import ENGINEER, SUPPORT, client, main  # noqa: F401

ROOT = "/portal/mercury"
HEAD = {"X-Cliff": "mercury"}


def account(shop, name, register=True):
    return shop.post(
        ROOT + "/session",
        headers=HEAD,
        json={"handle": name, "password": "local-demo-" + name, "register": register},
    )


def test_exchange(client, monkeypatch):  # noqa: F811
    with TestClient(main.app) as shopper:
        assert account(shopper, "river").status_code == 200
        draft = {"kind": "feature", "subject": "Export orders", "body": "I want an order report."}
        key = shopper.post(ROOT + "/threads", headers=HEAD, json=draft).json()["id"]
        url = ROOT + "/threads/" + key
        path = "/desk/" + key
        detail = client.get("/tickets/" + key, headers=ENGINEER).json()
        assert detail["conversation"]["kind"] == "feature"
        assert shopper.get("/tickets").status_code == 401
        assert shopper.post(path, json={"body": "impersonate"}).status_code == 401
        assert (
            shopper.post(url, headers=HEAD, json={"body": "fake", "action": "note"}).status_code
            == 422
        )
        assert (
            client.get("/tickets", headers=ENGINEER).json()[0]["conversation"]["kind"] == "feature"
        )
        assert (
            client.post(
                "/tickets/" + key + "/investigations", headers=ENGINEER, json={"scope": "delivery"}
            ).status_code
            == 409
        )
        for action in ("note", "reply", "accept"):
            assert (
                client.post(
                    path, headers=ENGINEER, json={"body": "Team " + action, "action": action}
                ).status_code
                == 201
            )
        public = shopper.get(url, headers=HEAD).json()
        assert public["status"] == "accepted"
        assert [m["type"] for m in public["messages"]] == ["report", "reply", "accept"]
        assert "Team note" not in str(public)
        assert shopper.post(url, headers=HEAD, json={"body": "Thank you!"}).status_code == 201
        staff = client.get(path, headers=ENGINEER).json()
        assert "Team note" in str(staff)
        assert staff["messages"][-1]["body"] == "Thank you!"
        assert (
            client.post(
                path, headers=SUPPORT, json={"body": "Later", "action": "defer"}
            ).status_code
            == 403
        )
        assert shopper.delete(ROOT + "/session", headers=HEAD).is_success
        assert shopper.get(url, headers=HEAD).status_code == 401
        assert account(shopper, "nina").is_success
        assert shopper.get(url, headers=HEAD).status_code == 404
        assert shopper.post(url, headers=HEAD, json={"body": "wrong owner"}).status_code == 404
        assert not shopper.get(ROOT + "/threads", headers=HEAD).json()["items"]
        assert account(shopper, "river", False).is_success
        assert shopper.get(url, headers=HEAD).json()["messages"] == [
            m for m in staff["messages"] if m["type"] != "note"
        ]


def test_session_boundary(client):  # noqa: F811
    assert client.get(ROOT + "/threads").status_code == 422
    assert (
        client.get(ROOT + "/threads", headers={**HEAD, "Sec-Fetch-Site": "cross-site"}).status_code
        == 403
    )
    assert account(client, "jordan", False).status_code == 401
    assert account(client, "jordan").is_success
    assert account(client, "jordan").status_code == 409
    assert client.get(ROOT + "/threads", headers=HEAD).headers["cache-control"].endswith("no-store")
    assert (
        client.post(
            ROOT + "/threads",
            headers=HEAD,
            json={"body": "x", "kind": "problem", "subject": "Empty", "customer": "other"},
        ).status_code
        == 422
    )


def test_demo_chat_is_opt_in_and_cannot_ship(client, monkeypatch):  # noqa: F811
    monkeypatch.setattr(main.app.state, "preview", True, raising=False)
    monkeypatch.setattr(main.app.state, "demo_chat", False, raising=False)
    headers = {"Authorization": "Bearer local-preview"}
    with TestClient(main.app, base_url="http://127.0.0.1", client=("127.0.0.1", 61322)) as local:
        r = local.post(
            ROOT + "/session",
            headers=HEAD,
            json={"handle": "test_cora", "password": "demo-password-03", "register": True},
        )
        assert r.status_code == 200
        key = local.post(
            ROOT + "/threads",
            headers=HEAD,
            json={"kind": "question", "subject": "Delivery times", "body": "When do you deliver?"},
        ).json()["id"]
        p = "/desk/" + key
        assert local.post(p, headers=headers, json={"body": "Tuesday."}).status_code == 401
        monkeypatch.setattr(main.app.state, "demo_chat", True)
        assert local.post(p, headers=headers, json={"body": "Tuesday."}).status_code == 201
        assert (
            local.get(ROOT + "/threads/" + key, headers=HEAD).json()["messages"][-1]["body"]
            == "Tuesday."
        )
        for op in ("review", "releases"):
            assert (
                local.post(
                    "/investigations/" + key + "/" + op, headers=headers, json={}
                ).status_code
                == 401
            )


def test_feedback_requires_verified_release(client, monkeypatch):  # noqa: F811
    from apps.api import store as db, desk

    with TestClient(main.app) as shopper:
        assert account(shopper, "cedar").status_code == 200
        draft = {"kind": "problem", "subject": "Checkout fails", "body": "Saved address rejected."}
        key = shopper.post(ROOT + "/threads", headers=HEAD, json=draft).json()["id"]
        url = ROOT + "/threads/" + key
        target = url + "/confirmation"

        def feedback(fixed):
            return shopper.post(target, headers=HEAD, json={"sequence": seq, "fixed": fixed})

        seq = shopper.get(url, headers=HEAD).json()["sequence"]
        assert feedback(True).status_code == 409
        # Recreate the verified slot in the disposable database.
        with db.write(main.engine) as conn:
            db.transition(conn, key, "verified", terminal=True)
            conn.execute(
                db.live.insert()
                .prefix_with("OR IGNORE")
                .values(id="mercury", run=key, revision="fixture")
            )
            conn.execute(db.live.update().where(db.live.c.id == "mercury").values(run=key))
            desk.notify_verified(conn, key)
        record = shopper.get(url, headers=HEAD).json()
        seq = record["sequence"]
        assert record["can_confirm"] is True
        assert record["messages"][-1]["type"] == "verified"
        assert feedback(False).status_code == 201
        assert feedback(True).status_code == 409
        reopened = shopper.get(url, headers=HEAD).json()
        assert reopened["status"] == "open"
        assert not reopened["can_confirm"]
        assert len(reopened["messages"]) == 3
        with db.write(main.engine) as conn:
            desk.notify_verified(conn, key)
        seq = shopper.get(url, headers=HEAD).json()["sequence"]
        assert feedback(True).status_code == 201
        assert shopper.get(url, headers=HEAD).json()["status"] == "resolved"


def test_engineer_delete(client):  # noqa: F811
    assert account(client, "delete_demo").status_code == 200
    draft = {"kind": "feature", "subject": "Edit orders", "body": "Can I edit a saved order?"}
    key = client.post(ROOT + "/threads", headers=HEAD, json=draft).json()["id"]
    path = "/tickets/" + key
    assert client.delete(path, headers=SUPPORT).status_code == 403
    assert client.delete(path, headers=ENGINEER).status_code == 200
    assert client.get(path, headers=ENGINEER).status_code == 404
    assert client.get("/tickets", headers=ENGINEER).json() == []
    assert client.get(ROOT + "/threads", headers=HEAD).json()["items"] == []
    assert client.get(ROOT + "/threads/" + key, headers=HEAD).status_code == 404
    assert client.delete(path, headers=ENGINEER).status_code == 404


def test_walkthrough_is_loopback_only(client, monkeypatch):  # noqa: F811
    url = ROOT + "/threads"
    with TestClient(main.app, base_url="http://127.0.0.1", client=("127.0.0.1", 12345)) as local:
        assert local.get(url, headers=HEAD).status_code == 401
        with main.db.write(main.engine) as conn:
            conn.execute(
                main.db.customers.insert().values(
                    id="walkthrough", name="demo-customer", salt="00", password_hash="00"
                )
            )
        monkeypatch.setattr(main.app.state, "walkthrough", True, raising=False)
        assert local.get(url, headers=HEAD).json()["name"] == "demo-customer"
        assert local.get(url, headers={**HEAD, "host": "external.example"}).status_code == 401
        assert local.get("/tickets").status_code == 401
