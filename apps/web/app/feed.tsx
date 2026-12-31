"use client";
import { demo } from "./demo";
import { useState, useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { access, active, failure, ApiError, pretty, type Run } from "./client";
import { useSession } from "./workspace";
import { Button } from "./ui";

const eventSchema = z.object({
  id: z.number().int().positive().safe(),
  topic: z.string(),
  kind: z.string(),
  state: z.string(),
  detail: z.string(),
  created: z.string(),
  terminal: z.boolean(),
});
type Entry = z.output<typeof eventSchema>;
const detailSchema = z.object({
  at: z.number(),
  action: z.string(),
  stage: z.string(),
  evidence: z.number().int().nonnegative().nullish(),
});
function parse(row: Entry) {
  try {
    return detailSchema.safeParse(JSON.parse(row.detail)).data;
  } catch {
    return undefined;
  }
}
export async function consume(
  stream: ReadableStream<Uint8Array>,
  topic: string,
  accept: (event: Entry) => void,
) {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      buffer += decoder.decode(value, { stream: true });
      if (buffer.length > 1000000) throw new Error("Frame too large");
      const frames = buffer.split(/\r?\n\r?\n/);
      buffer = frames.pop() ?? "";
      for (const frame of frames) {
        const fields = frame.split(/\r?\n/);
        const body = fields
          .filter((f) => f.startsWith("data:"))
          .map((f) => f.slice(5))
          .join("\n");
        if (!body) continue;
        const entry = eventSchema.parse(JSON.parse(body));
        if (
          entry.topic !== topic ||
          String(entry.id) !==
            fields
              .find((f) => f.startsWith("id:"))
              ?.slice(3)
              .trim()
        )
          throw new Error("Incorrect stream");
        accept(entry);
      }
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}

export function useFeed(path: string, enabled = true) {
  const { token } = useSession();
  const client = useQueryClient();
  const [entries, set] = useState<Entry[]>([]);
  const [connection, update] = useState(demo ? "History loaded" : "Connecting");
  const [generation, restart] = useState(0);
  useEffect(() => {
    if (demo) return;
    if (!enabled || !token) return;
    const controller = new AbortController();
    const topic = path.split("/").at(-1) ?? "";
    if (!topic) return;
    let cursor = 0,
      delay = 750,
      finished = false;
    const seen: Entry[] = [];
    let timeout: ReturnType<typeof setTimeout>;
    let refresh: ReturnType<typeof setTimeout> | undefined;
    function sync() {
      refresh = undefined;
      void client.invalidateQueries({
        predicate: (q) => {
          const key = String(q.queryKey[0]);
          return (
            key.startsWith(path) ||
            key.startsWith("tickets") ||
            (path.startsWith("releases/") &&
              ["mercury", "releases"].includes(key))
          );
        },
      });
    }
    async function connect() {
      if (controller.signal.aborted) return;
      try {
        const response = await fetch(
          "/api/" + path + "/events",
          {
            headers: {
              ...access(token),
              Accept: "text/event-stream",
              ...(cursor ? { "Last-Event-ID": String(cursor) } : {}),
            },
            signal: controller.signal,
            cache: "no-store",
            redirect: "error",
          },
        );
        if (response.status === 204) {
          update("History loaded");
          sync();
          return;
        }
        if (!response.ok) throw failure(response.status);
        if (
          !response.body ||
          !response.headers.get("content-type")?.startsWith("text/event-stream")
        )
          throw new Error();
        update("Connected");
        await consume(response.body, topic, (entry) => {
          if (controller.signal.aborted || entry.id <= cursor) return;
          cursor = entry.id;
          delay = 750;
          seen.push(entry);
          finished = entry.terminal;
          set([...seen]);
          if (!refresh) refresh = setTimeout(sync, 400);
        });
        if (finished) {
          update("History loaded");
          return;
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        if (
          error instanceof ApiError &&
          [401, 403, 404, 409].includes(error.status)
        ) {
          update(error.message);
          return;
        }
      }
      if (!controller.signal.aborted) {
        update("Connection interrupted · reconnecting");
        timeout = setTimeout(connect, delay);
        delay = Math.min(delay * 2, 12000);
      }
    }
    void connect();
    return () => {
      controller.abort();
      clearTimeout(timeout);
      clearTimeout(refresh);
    };
  }, [path, token, client, enabled, generation]);
  return { entries, connection, reconnect: () => restart((x) => x + 1) };
}

const stages = ["Triage", "Reproduction", "Diagnosis", "Repair", "Validation"];
function phase(stage: string) {
  if (/reproduc|initializ|context/.test(stage)) return 1;
  if (/diagnos/.test(stage)) return 2;
  if (/patch|repairing/.test(stage)) return 3;
  if (/validat|review/.test(stage)) return 4;
  return 0;
}
function when(time: string) {
  return new Date(time).toLocaleTimeString(undefined, { hour12: false });
}
export function Timeline({ item }: { item: Run }) {
  const { entries, connection, reconnect } = useFeed(
    "investigations/" + item.id,
  );
  const [follow, change] = useState(true);
  const pane = useRef<HTMLDivElement>(null);
  const [now, tick] = useState<number>();
  const live = active.has(item.state);
  useEffect(() => {
    if (!live) return;
    const clock = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(clock);
  }, [live]);
  const visible = entries.filter(
    (e) =>
      !/(started|collected)$/.test(e.kind) ||
      e.kind === "investigation_started" ||
      (e.kind === "tool_started" && e === entries.at(-1)),
  );
  const latest = entries.at(-1);
  const action = latest && parse(latest);
  const stage = live ? (action?.stage ?? item.stage) : item.stage;
  const current = stage ? phase(stage) : -1;
  const began = entries.find(
    (e) => e.state === "running" || e.state === "queued",
  );
  const end = live ? now : latest ? Date.parse(latest.created) : null;
  const elapsed =
    began && end
      ? Math.max(0, Math.round((end - Date.parse(began.created)) / 1000))
      : undefined;
  useEffect(() => {
    if (pane.current && follow)
      pane.current.scrollTop = pane.current.scrollHeight;
  }, [latest, follow]);
  return (
    <section className="activity" aria-label="Investigation timeline">
      {demo && (
        <p>
          Example investigation: customer report received → checkout reproduced
          → draft prepared → checks compared.
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2>Investigation timeline</h2>
        <div className="text-xs text-muted">
          <span role="status">{connection}</span>{" "}
          {connection !== "Connected" && connection !== "History loaded" && (
            <Button onClick={reconnect}>Reconnect</Button>
          )}
        </div>
      </div>
      {entries.length > 0 && (
        <ol className="phases">
          {stages.map((name, i) => (
            <li
              key={name}
              aria-current={i === current && live ? "step" : undefined}
              className={
                entries.some((e) => {
                  const name = parse(e)?.stage ?? e.state;
                  return (
                    /triag|reproduc|initializ|context|diagnos|patch|repairing|validat|review/.test(
                      name,
                    ) && phase(name) === i
                  );
                })
                  ? "visited"
                  : ""
              }
            >
              {name}
            </li>
          ))}
        </ol>
      )}
      {latest && (
        <div className="flex flex-wrap justify-between gap-2 text-[13px]">
          <span aria-live="polite">
            {live ? "Current action" : "Last activity"} ·{" "}
            {pretty(action?.action || latest?.state || item.state)}
          </span>
          {elapsed !== undefined && (
            <span className="font-mono text-xs text-muted">
              Elapsed {Math.floor(elapsed / 60)}m {elapsed % 60}s
            </span>
          )}
        </div>
      )}
      <div
        className="history"
        ref={pane}
        tabIndex={0}
        role="region"
        aria-label="Activity history"
        onScroll={(e) => {
          const el = e.currentTarget;
          change(el.scrollHeight - el.scrollTop - el.clientHeight < 20);
        }}
      >
        {visible.length ? (
          <ol>
            {visible.map((e) => {
              const meta = parse(e);
              return (
                <li
                  key={e.id}
                  className={
                    live && e === latest && follow && connection === "Connected"
                      ? "arrival"
                      : undefined
                  }
                >
                  <time dateTime={e.created}>{when(e.created)}</time>
                  <span>
                    {pretty(e.kind === "state" ? e.state : e.kind)}
                    {meta?.action && (
                      <span className="text-muted">
                        {" "}
                        · {pretty(meta.action)}
                      </span>
                    )}
                    {!meta && e.detail && <span> · {pretty(e.detail)}</span>}
                  </span>
                  {meta?.evidence != null && (
                    <code title="Evidence index">#{meta.evidence}</code>
                  )}
                </li>
              );
            })}
          </ol>
        ) : (
          <p className="text-muted">
            {connection === "History loaded"
              ? "No events were recorded."
              : "Waiting for recorded events."}
          </p>
        )}
      </div>
      {!follow && (
        <Button
          onClick={() => {
            change(true);
            pane.current?.focus();
          }}
        >
          Jump to latest
        </Button>
      )}
    </section>
  );
}
