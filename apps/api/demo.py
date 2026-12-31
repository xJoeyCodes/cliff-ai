"""Single worker demo with independent loopback listeners."""

import asyncio
import os
import uvicorn
walkthrough = os.getenv("CLIFF_WALKTHROUGH") == "1"
if walkthrough:
    os.environ["CLIFF_DATABASE_URL"] = "sqlite:///./.venv/walkthrough.db"

from apps.api.main import app, db, engine  # noqa: E402


async def serve():
    if walkthrough:
        import secrets

        db.migrate(engine)
        with db.write(engine) as conn:
            if not db.row(conn, db.customers, "walkthrough"):
                conn.execute(
                    db.customers.insert().values(
                        id="walkthrough",
                        name="demo-customer",
                        salt=secrets.token_hex(16),
                        password_hash=secrets.token_hex(32),
                    )
                )
        app.state.walkthrough = True
    app.state.preview = walkthrough or os.getenv("CLIFF_LOCAL_PREVIEW") == "1"
    app.state.demo_chat = walkthrough or os.getenv("CLIFF_DEMO_CHAT") == "1"
    operator = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=8000, access_log=False))
    controller = asyncio.create_task(operator.serve())
    while not operator.started and not controller.done():
        await asyncio.sleep(0.1)
    if controller.done():
        return await controller
    await asyncio.to_thread(app.state.live.ready)
    shop = uvicorn.Server(
        uvicorn.Config(
            app.state.live, host="127.0.0.1", port=8100, lifespan="off", access_log=False
        )
    )
    mercury = asyncio.create_task(shop.serve())
    try:
        await asyncio.wait([controller, mercury], return_when=asyncio.FIRST_COMPLETED)
    finally:
        operator.should_exit = shop.should_exit = True
        await asyncio.gather(controller, mercury)


if __name__ == "__main__":
    asyncio.run(serve())
