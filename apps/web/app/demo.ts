// Browser-only walkthrough. No operator credentials or API requests.
export const demo = process.env.NEXT_PUBLIC_CLIFF_DEMO_MODE === "1";
const key = "cliff.prototype.v1";
type Message = {
  sender: string;
  body: string;
  type: string;
  id: number;
  created: string;
};
type Thread = {
  id: string;
  subject: string;
  kind: string;
  status: string;
  messages: Message[];
  run?: string;
  decision?: "approve" | "reject";
  comment?: string;
  line?: string;
  version?: string;
  shipped?: boolean;
};
const now = () => new Date().toISOString();
const uid = () => crypto.randomUUID().replaceAll("-", "");
function create(subject: string, body: string, kind: string): Thread {
  return {
    id: uid(),
    subject,
    kind,
    status: kind === "feature" ? "proposed" : "open",
    messages: [
      { id: 1, sender: "customer", created: now(), type: "report", body },
    ],
  };
}
export function resetDemo() {
  localStorage.removeItem(key);
}
function examples() {
  const checkout = create(
    "Saved address rejected at checkout",
    "I selected Studio at checkout. The postal code is visible but Mercury keeps asking me for it.",
    "problem",
  );
  checkout.run = uid();
  return [
    checkout,
    create(
      "Export order history",
      "Could I download a spreadsheet of my orders?",
      "feature",
    ),
    create(
      "Field notebook missing from results",
      "When I filter by price, the notebook at my limit disappears.",
      "problem",
    ),
  ];
}
function summary(t: Thread) {
  const last = t.messages[t.messages.length - 1];
  return {
    id: t.id,
    subject: t.subject,
    kind: t.kind,
    status: t.status,
    updated: last.created,
    author: "demo-customer",
    last: last.body,
    sender: last.sender,
    sequence: last.id,
    progress: t.shipped ? "Fix available" : null,
    can_confirm: !!t.shipped,
  };
}
function investigation(t: Thread) {
  return {
    id: t.run,
    ticket: t.id,
    created: t.messages[0].created,
    state: t.shipped
      ? "verified"
      : t.decision === "approve"
        ? "approved"
        : t.decision
          ? "rejected"
          : "awaiting_engineer_review",
    scope: "delivery",
    stage: "review",
    simulated: true,
  };
}
function ticket(t: Thread) {
  return {
    id: t.id,
    conversation: summary(t),
    description: t.subject + " — " + t.messages[0].body,
    created: t.messages[0].created,
    investigations: t.run ? [investigation(t)] : [],
  };
}
function proposal(t: Thread) {
  const stage = investigation(t).state;
  const binding = {
    baseline: "0".repeat(40),
    revision: t.version ?? "1".repeat(64),
    digest: t.version ?? "2".repeat(64),
    proof: t.version ?? "3".repeat(64),
  };
  return {
    stage,
    verified: false,
    decision: t.decision
      ? {
          binding,
          decision: t.decision,
          actor: "Demo engineer",
          comment: t.comment ?? "",
          created: t.messages.at(-1)!.created,
        }
      : null,
    report: {
      description: t.subject,
      stage,
      execution: "simulation",
      provider: "Illustrative Mercury example",
      baseline: binding.baseline,
      candidate: binding.revision,
      triage: {
        expected: "Checkout accepts the saved address.",
        observed: "Checkout returns 422.",
        feature: "Mercury checkout",
      },
      proposed_causes: [
        {
          cause: "Studio stores postalCode but checkout reads postal_code.",
          path: "shop.py",
        },
      ],
      proposed_edits: [
        {
          summary:
            "Accept the alternate field when the standard key is absent.",
          risk: "Check other saved addresses.",
        },
      ],
    },
    change: {
      ...binding,
      status: t.decision ? stage : "pending",
      diff: '--- a/shop.py\n+++ b/shop.py\n@@ -94 +94 @@\n-        if not address.get("postal_code", "").isdigit():\n+        if not address.get("postal_code", address.get("postalCode", "")).isdigit():'.replace(
        /\n\+[^\n]+$/,
        (line) => (t.line ? "\n+" + t.line : line),
      ),
    },
  };
}
export async function demoFetch(url: string, options: RequestInit = {}) {
  const [path, query] = url.slice(5).split("?");
  const params = new URLSearchParams(query);
  const [area, id, part] = path.split("/");
  const data = JSON.parse(String(options.body ?? "{}"));
  const saved = localStorage.getItem(key);
  const rows: Thread[] = saved ? JSON.parse(saved) : examples();
  if (!saved) localStorage.setItem(key, JSON.stringify(rows));
  function save(result: object) {
    localStorage.setItem(key, JSON.stringify(rows));
    return Response.json(result);
  }
  const write = options.method === "POST";
  const portal = "portal/mercury/threads";
  if (path === "session")
    return Response.json({ capability: "engineer", scopes: ["delivery"] });
  if (path === "mercury")
    return Response.json({
      revision: null,
      run: null,
      baseline: "0".repeat(40),
      ready: false,
      busy: false,
    });
  if (path === "releases")
    return Response.json(
      rows
        .filter((t) => t.shipped)
        .map((t) => ({
          id: t.run,
          run: t.run,
          state: "verified",
          actor: "Demo engineer",
          detail: "Simulated release only",
          candidate: "1".repeat(64),
          previous: "0".repeat(40),
          created: t.messages.at(-1)!.created,
        })),
    );
  if (path === portal) {
    if (write) {
      const item = create(data.subject, data.body, data.kind);
      rows.unshift(item);
      return save({ id: item.id });
    }
    return Response.json({ name: "demo-customer", items: rows.map(summary) });
  }
  if (path === "tickets") {
    if (write) {
      const t = create(data.description, data.description, "problem");
      rows.unshift(t);
      return save(ticket(t));
    }
    const term = params.get("q")?.toLowerCase() || "";
    return Response.json(
      rows
        .filter((t) => ticket(t).description.toLowerCase().includes(term))
        .slice(Number(params.get("offset")))
        .map(ticket),
    );
  }
  const team = area === "desk";
  const t = rows.find((t) =>
    area === "investigations" || area === "releases"
      ? t.run === id
      : t.id === (team || area === "tickets" ? id : path.split("/")[3]),
  );
  if (!t) return Response.json({ error: "unknown_demo_item" }, { status: 404 });
  if (team || path.startsWith(portal + "/")) {
    if (write) {
      const type =
        data.action ??
        (data.fixed === undefined
          ? "reply"
          : data.fixed
            ? "resolve"
            : "reopen");
      const states: Record<string, string> = {
        ask: "waiting",
        accept: "accepted",
        decline: "declined",
        defer: "deferred",
        resolve: "resolved",
        reopen: "open",
      };
      t.status =
        states[type] ?? (!team && t.status === "waiting" ? "open" : t.status);
      t.messages.push({
        id: t.messages.length + 1,
        sender: team ? "demo" : "customer",
        type,
        created: now(),
        body:
          data.body || (data.fixed ? "It works now." : "I still need help."),
      });
      return save({ id: t.id });
    }
    return Response.json({
      ...summary(t),
      messages: t.messages.filter((m) => team || m.type !== "note"),
    });
  }
  if (area === "tickets") {
    if (options.method === "DELETE") {
      rows.splice(rows.indexOf(t), 1);
      return save({ id: t.id });
    }
    if (part === "investigations" && write) {
      t.run = uid();
      delete t.decision;
      delete t.line;
      delete t.version;
      t.shipped = false;
      return save(investigation(t));
    }
    return Response.json(ticket(t));
  }
  const run = investigation(t);
  if (area === "releases")
    return Response.json({
      id,
      run: id,
      state: "verified",
      actor: "Demo engineer",
      detail: "Illustrative checkout verification",
      candidate: "1".repeat(64),
      previous: "0".repeat(40),
      created: run.created,
    });
  if (!part) return Response.json(run);
  if (part === "releases" && write && t.decision === "approve") {
    t.shipped = true;
    return save({ id });
  }
  if (part === "demo-draft" && write) {
    if (
      t.decision ||
      data.revision !== proposal(t).change.revision ||
      typeof data.line !== "string" ||
      !data.line.trim() ||
      data.line.length > 240 ||
      /[\r\n]/.test(data.line)
    )
      return Response.json({}, { status: 409 });
    t.line = data.line;
    t.version = uid() + uid();
    return save({ id });
  }
  if (part === "review") {
    if (write) {
      if (
        data.revision !== proposal(t).change.revision ||
        t.decision ||
        !["approve", "reject"].includes(data.decision)
      )
        return Response.json({}, { status: 409 });
      t.decision = data.decision;
      t.comment = data.comment;
      return save(proposal(t).decision!);
    }
    return Response.json(proposal(t));
  }
  if (t.version && part === "tests") return Response.json([]);
  const tools = [
    "Saved address rejected: HTTP 422",
    "Studio checkout: HTTP 200",
    "Depot checkout: unchanged",
  ].map((output, i) => ({
    operation: i === 2 ? "run_existing_tests" : "run_regression_test",
    output,
    classification: i ? "ok" : "assertion_failed",
    exit_code: i ? 0 : 1,
    ...(i ? { candidate: "1".repeat(64) } : {}),
  }));
  if (part === "tests")
    return Response.json(
      tools.map((observation, position) => ({ position, observation })),
    );
  if (part === "evidence")
    return Response.json({
      tools: t.version ? tools.slice(0, 1) : tools,
      artifacts: [],
    });
  return Response.json([]);
}
