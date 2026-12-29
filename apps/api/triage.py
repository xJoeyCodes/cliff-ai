from typing import Protocol, TypedDict

from langgraph.graph import END, START, StateGraph

from packages.contracts.models import Ticket, Triage


class Provider(Protocol):
    async def classify(self, ticket: Ticket) -> Triage: ...


class State(TypedDict, total=False):
    ticket: Ticket
    proposal: Triage


def build_graph(provider: Provider):
    async def classify(state: State):
        return {"proposal": await provider.classify(state["ticket"])}

    graph = StateGraph(State)
    graph.add_node("classify", classify)
    graph.add_edge(START, "classify")
    graph.add_edge("classify", END)
    return graph.compile()
