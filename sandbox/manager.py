import base64
import json
import subprocess
import tempfile
import threading
import time
from pathlib import Path
from uuid import uuid4

from pydantic import BaseModel

from sandbox.policy import Call, Scope, apply, baseline, delta, digest

REV = Path("scripts/mercury.rev").read_text().strip()
IMAGE = "cliff-mercury:" + REV
LIMITS = [
    "--read-only",
    "--cap-drop=ALL",
    "--security-opt=no-new-privileges",
    "--user=65534:65534",
    "--memory=768m",
    "--memory-swap=768m",
    "--cpus=1",
    "--pids-limit=128",
    "--tmpfs=/tmp:rw,nosuid,nodev,size=128m,mode=1777",
    "--shm-size=64m",
    "--log-opt=max-size=1m",
    "--log-opt=max-file=1",
]
PROFILES = {
    "delivery": (
        "studio_checkout",
        {"status": 422, "result": {"detail": "Enter a valid postal code"}, "orders": 0},
        {"status": 200, "result": {"total": 12, "order": 1}, "orders": 1},
    ),
    "budget": (
        "notebook_limit",
        {"status": 200, "names": []},
        {"status": 200, "names": ["Field notebook"]},
    ),
    "layout": (
        "compact_reload",
        {"status": 200, "saved": {"compactView": True}, "compact": False},
        {"status": 200, "compact": True},
    ),
}


def build():
    with tempfile.TemporaryDirectory() as directory:
        root = Path(directory)
        files = baseline(REV)
        for name in ("requirements.txt", "index.html", "test_shop.py"):
            (root / name).write_bytes(files[name])
        for name in ("Dockerfile", "worker.py"):
            (root / name).write_bytes(Path("sandbox/engine", name).read_bytes())
        subprocess.run(["docker", "build", "-t", IMAGE, directory], check=True, timeout=900)


class Invocation(BaseModel):
    investigation_id: str
    operation: str
    candidate: str
    timestamp: float
    exit_code: int
    classification: str
    output: str
    artifacts: dict[str, int]


class SandboxManager:
    def __init__(self, scope: Scope):
        self.id = uuid4().hex
        self.profile = PROFILES[scope]
        self.scope = scope
        self.files = baseline(REV)
        self.original = self.files["shop.py"]
        self.source = self.original
        self.spec = None
        self.events = []
        self.artifacts = {}
        self.actions = []
        self.closed = threading.Event()
        self.lock = threading.Lock()
        self.app = "cliff-" + self.id
        self.image = (
            subprocess.check_output(
                ["docker", "image", "inspect", "--format={{.Id}}", IMAGE], timeout=10
            )
            .decode()
            .strip()
        )
        self.timer = threading.Timer(600, self.cancel)
        self.timer.daemon = True
        self.timer.start()
        try:
            self.start()
        except BaseException:
            self.cancel()
            raise

    def __enter__(self):
        return self

    def __exit__(self, *args):
        self.cancel()

    def remove(self):
        for name in (self.app + "-tool", self.app):
            subprocess.run(
                ["docker", "rm", "-f", name],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                timeout=8,
            )

    def cancel(self):
        self.closed.set()
        self.timer.cancel()
        self.remove()

    def _docker(self, args, data=b"", limit=65536, timeout=25, background=False):
        if self.closed.is_set():
            raise InterruptedError()
        process = subprocess.Popen(
            ["docker", *args],
            stdin=subprocess.PIPE,
            stdout=subprocess.DEVNULL if background else subprocess.PIPE,
            stderr=subprocess.STDOUT if args[0] == "logs" else subprocess.DEVNULL,
        )
        expired = threading.Event()

        def expire():
            expired.set()
            process.kill()

        timer = threading.Timer(timeout, expire)
        timer.start()
        try:
            process.stdin.write(data)
            process.stdin.close()
            if background:
                self.server = process
                return
            output = process.stdout.read(limit + 1)
            if len(output) > limit:
                raise OverflowError()
            code = process.wait()
            if expired.is_set():
                raise TimeoutError()
            if code != 0:
                raise RuntimeError("docker command failed")
            return output
        finally:
            timer.cancel()
            if not background or not hasattr(self, "server") or self.server is not process:
                if process.poll() is None:
                    process.kill()
                process.wait()

    def launch(self, mode, data):
        server = mode == "serve"
        name = self.app if server else self.app + "-tool"
        network = "container:" + self.app if mode == "probe" else "none"
        return self._docker(
            ["run", "--rm", "-i", "--name", name, "--network", network, *LIMITS, self.image, mode],
            data,
            limit=800000,
            background=server,
        )

    def start(self):
        self.remove()
        self.launch("serve", self.source)
        for _ in range(5):
            if self.server.poll() is not None:
                raise RuntimeError("startup")
            try:
                if self.probe(route="/shop", method="GET")["status"] == 200:
                    return
            except RuntimeError:
                time.sleep(0.25)
        raise TimeoutError()

    def probe(self, **kwargs):
        return json.loads(self.launch("probe", json.dumps(kwargs).encode()))

    def _execute(self, call):
        op = call.operation
        if op == "list_files":
            return [name for name in self.files if name in ("shop.py", "index.html")]
        if op == "read_file":
            return self.files[call.path].decode()
        if op == "search_code":
            return [
                (name, i, line[:200])
                for name, data in self.files.items()
                if name in ("shop.py", "index.html")
                for i, line in enumerate(data.decode().splitlines(), 1)
                if call.query in line
            ][:40]
        if op == "inspect_application_logs":
            return self._docker(["logs", "--tail", "50", self.app]).decode(errors="replace")
        if op in ("inspect_application_route", "perform_http_request"):
            return self.probe(
                route=call.route,
                method="GET"
                if op == "inspect_application_route" or call.route in ("/", "/shop")
                else "POST",
            )
        if op in ("perform_browser_action", "capture_screenshot", "reproduce_issue"):
            if op == "reproduce_issue":
                self.actions = ["add", "studio", "checkout"]
            elif call.action == "navigate":
                self.actions = []
            elif call.action:
                self.actions.append(call.action)
            if len(self.actions) > 8:
                raise ValueError("action budget")
            return self.probe(actions=self.actions)
        if op == "register_regression_test":
            if self.spec or call.spec != self.profile[0] or self.source != self.original:
                raise ValueError("spec denied")
            self.actions = []
        if op in ("register_regression_test", "run_regression_test"):
            if not self.spec and not call.spec:
                raise ValueError("missing spec")
            self.start()
            observed = self.probe(spec=self.profile[0])
            if self.source == self.original and observed != self.profile[1]:
                raise RuntimeError("unexpected baseline")
            self.spec = self.profile[0]
            expected = self.profile[2]
            return {
                "spec": self.spec,
                "observed": observed,
                "passed": all(observed.get(k) == v for k, v in expected.items()),
            }
        if op == "apply_patch":
            if not self.spec or self.source != self.original:
                raise ValueError("baseline required")
            self.source = apply(self.original, call.patch, self.scope)
            self.files["shop.py"] = self.source
            self.actions = []
            self.start()
        if op in ("inspect_diff", "apply_patch"):
            patch = delta(self.original, self.source)
            return {"diff": patch, "digest": digest(patch.encode())}
        if op == "run_existing_tests":
            return self.launch("tests", self.source).decode(errors="replace")
        raise ValueError("unknown operation")

    def invoke(self, **kwargs):
        with self.lock:
            if self.closed.is_set() or len(self.events) >= 64:
                self.cancel()
                raise InterruptedError()
            refs = {}
            status = 0
            category = "ok"
            try:
                result = self._execute(Call(**kwargs))
                if isinstance(result, dict) and "image" in result:
                    image = base64.b64decode(result.pop("image"), validate=True)
                    key = digest(image)
                    if (
                        len(image) > 500000
                        or sum(map(len, self.artifacts.values())) + len(image) > 4000000
                    ):
                        raise OverflowError()
                    self.artifacts[key] = image
                    refs[key] = len(image)
                if isinstance(result, dict) and result.get("passed") is False:
                    status, category = 1, "assertion_failed"
                output = json.dumps(result)
                if len(output) > 16000:
                    output = json.dumps({"truncated": True, "preview": output[:3500]})
            except (ValueError, IndexError) as error:
                status, category, output = 2, "invalid", type(error).__name__
            except Exception as error:
                status, category, output = 3, "infrastructure", type(error).__name__
                if isinstance(error, TimeoutError):
                    category = "timeout"
                elif self.closed.is_set():
                    category = "cancelled"
                self.cancel()
            record = Invocation(
                investigation_id=self.id,
                operation=str(kwargs.get("operation"))[:40],
                candidate=digest(self.source),
                timestamp=time.time(),
                exit_code=status,
                classification=category,
                output=output,
                artifacts=refs,
            )
            self.events.append(record)
            return record
