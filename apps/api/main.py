import asyncio
import os
from contextlib import asynccontextmanager
from uuid import uuid4

from fastapi import FastAPI, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy import Column, MetaData, String, Table, create_engine, select

from packages.contracts.models import Investigation, Ticket

engine = create_engine(os.getenv("CLIFF_DATABASE_URL", "sqlite:///./cliff.db"))
metadata = MetaData()
cases = Table(
    "investigations",
    metadata,
    Column("id", String, primary_key=True),
    Column("payload", String, nullable=False),
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    metadata.create_all(engine)
    yield
    engine.dispose()


app = FastAPI(title="Cliff", lifespan=lifespan)


@app.get("/health")
def health():
    with engine.connect() as connection:
        connection.execute(select(1))
    return {"status": "ok"}


@app.post("/tickets", status_code=201)
def submit(ticket: Ticket) -> Investigation:
    case = Investigation(id=uuid4().hex, ticket=ticket, state="triaging")
    with engine.begin() as connection:
        connection.execute(cases.insert().values(id=case.id, payload=case.model_dump_json()))
    return case


def read_case(case_id: str) -> Investigation:
    with engine.connect() as connection:
        payload = connection.scalar(select(cases.c.payload).where(cases.c.id == case_id))
    if payload is None:
        raise HTTPException(404)
    return Investigation.model_validate_json(payload)


@app.get("/investigations/{case_id}/events")
def events(case_id: str):
    initial = read_case(case_id)

    async def stream():
        previous = None
        case = initial
        while True:
            if case.state != previous:
                yield f"event: state\ndata: {case.model_dump_json()}\n\n"
                previous = case.state
            else:
                yield ": heartbeat\n\n"
            await asyncio.sleep(2)
            case = await asyncio.to_thread(read_case, case_id)

    return StreamingResponse(
        stream(), media_type="text/event-stream", headers={"Cache-Control": "no-cache"}
    )
