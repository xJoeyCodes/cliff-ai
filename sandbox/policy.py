import difflib
import hashlib
import re
import subprocess
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field, model_validator

File = Literal["shop.py", "index.html", "test_shop.py"]
Route = Literal[
    "/", "/shop", "/cart/Field%20notebook", "/checkout/studio", "/checkout/depot", "/reset"
]
Scope = Literal["delivery", "budget", "layout"]


def digest(data: bytes):
    return hashlib.sha256(data).hexdigest()


def baseline(revision: str):
    if not re.fullmatch("[a-f0-9]{40}", revision):
        raise ValueError("invalid revision")
    result = {}
    for name in ("shop.py", "index.html", "test_shop.py", "requirements.txt"):
        ref = f"{revision}:apps/demo-app/{name}"
        entry = subprocess.check_output(
            ["git", "ls-tree", revision, "--", ref.split(":")[1]], timeout=5
        )
        if not entry.startswith(b"100644 blob "):
            raise ValueError("regular files required")
        data = subprocess.check_output(["git", "show", ref], timeout=5)
        if len(data) > 64000:
            raise ValueError("oversize")
        result[name] = data
    return result


def delta(before: bytes, after: bytes):
    return "".join(
        difflib.unified_diff(
            before.decode().splitlines(True),
            after.decode().splitlines(True),
            "a/shop.py",
            "b/shop.py",
            n=0,
        )
    )


def apply(before: bytes, patch: str, scope: Scope):
    lines = before.decode().splitlines(True)
    # Only replace one scoped line. Never interpret paths or invoke a patch program.
    for index, line in enumerate(lines):
        if not line.strip().startswith(
            {
                "delivery": '{"id": "studio",',
                "layout": "state.update(settings.",
                "budget": 'and item["price"]',
            }[scope]
        ):
            continue
        replacement = patch.split("\n")[-2][1:] + "\n"
        if not re.fullmatch(
            {
                "delivery": r'    \{"id": "studio", "[a-zA-Z_]{1,24}": "2000"\},\n',
                "layout": r"        state.update\(settings.model_dump\((?:by_alias=(?:True|False))?\)\)\n",
                "budget": r'                and item\["price"\] (?:<|<=|==) maximum\n',
            }[scope],
            replacement,
        ):
            break
        lines[index] = replacement
        after = "".join(lines).encode()
        if after != before and patch == delta(before, after):
            return after
    raise ValueError("outside approved edit grammar")


class Call(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, frozen=True)
    operation: Literal[
        "list_files",
        "read_file",
        "search_code",
        "inspect_application_logs",
        "inspect_application_route",
        "perform_http_request",
        "perform_browser_action",
        "capture_screenshot",
        "reproduce_issue",
        "register_regression_test",
        "run_regression_test",
        "apply_patch",
        "inspect_diff",
        "run_existing_tests",
    ]
    path: File | None = None
    query: str | None = Field(None, min_length=1, max_length=80, pattern=r"\S")
    route: Route | None = None
    action: Literal["navigate", "add", "studio", "depot", "checkout", "assert_ready"] | None = None
    spec: Literal["studio_checkout", "notebook_limit", "compact_reload"] | None = None
    patch: str | None = Field(None, min_length=8, max_length=1024, pattern=r"^[^\r\x00]+\n$")

    @model_validator(mode="after")
    def shape(self):
        key = {
            "read_file": "path",
            "search_code": "query",
            "inspect_application_route": "route",
            "perform_http_request": "route",
            "perform_browser_action": "action",
            "register_regression_test": "spec",
            "apply_patch": "patch",
        }.get(self.operation)
        if self.model_fields_set != ({"operation", key} if key else {"operation"}) or (
            key and getattr(self, key) is None
        ):
            raise ValueError("wrong tool arguments")
        return self
