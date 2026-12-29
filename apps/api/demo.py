"""Single worker demo with independent loopback listeners."""

import asyncio
import os
import uvicorn
from apps.api.main import app


async def serve():
    app.state.preview = os.getenv("CLIFF_LOCAL_PREVIEW") == "1"
    app.state.demo_chat = os.getenv("CLIFF_DEMO_CHAT") == "1"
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
