"use client";
import { demo, demoFetch } from "./demo";
import { useRef, useState, useEffect, FormEvent } from "react";
import { z } from "zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUp, Ellipsis, X, LockKeyhole, RotateCw } from "lucide-react";
import { useSession } from "./workspace";
import { useActor } from "./client";
import "./channels.css";

import { info } from "./thread-schema";
export { info };
const history = info.extend({
  messages: z.array(
    z.object({
      id: z.number(),
      body: z.string(),
      sender: z.string(),
      created: z.string(),
      type: z.string(),
    }),
  ),
});
export type Summary = z.infer<typeof info>;
export const list = z.object({ name: z.string(), items: z.array(info) });
export const labels: Record<string, string> = {
  problem: "Problem",
  feature: "Feature request",
  question: "Question",
  feedback: "Feedback",
  open: "Received",
  proposed: "Awaiting decision",
  waiting: "Waiting for customer",
  deferred: "Deferred",
  declined: "Declined",
  accepted: "Accepted for planning",
  resolved: "Resolved",
  reply: "Reply",
  ask: "Ask for details",
  note: "Internal note",
  accept: "Accept for planning",
  defer: "Defer",
  decline: "Decline",
  resolve: "Resolve",
  reopen: "Reopen",
};
export const portal = "/portal/mercury";
export const time = (date: string) =>
  new Date(date).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
export class DeskError extends Error {
  constructor(
    public status: number,
    reason: string,
  ) {
    super(
      reason === "invalid_customer_login"
        ? "Check your username and password."
        : reason === "name_taken"
          ? "That username is in use. Sign in or choose another."
          : status === 401
            ? "Your session expired. Sign in again."
            : status === 404
              ? "This request is unavailable."
              : status === 409
                ? "The request changed. Check the latest decision."
                : status === 403
                  ? "Your role cannot do this."
                  : status === 422
                    ? "Check required fields and message length."
                    : "Could not reach Cliff. Check your connection and try again.",
    );
  }
}
export async function call<T>(
  path: string,
  schema: z.ZodType<T>,
  token = "",
  body?: object,
  remove = false,
  signal?: AbortSignal,
) {
  const res = await (demo ? demoFetch : fetch)("/api" + path, {
    method: remove ? "DELETE" : body ? "POST" : "GET",
    signal: signal ?? AbortSignal.timeout(15000),
    cache: "no-store",
    redirect: "error",
    headers: {
      "X-Cliff": "mercury",
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const value = await res.json().catch(() => null);
  if (!res.ok) throw new DeskError(res.status, value?.error ?? value?.detail);
  return schema.parse(value);
}
export function StatusLine({ item }: { item: Summary }) {
  const status = labels[item.status] ?? item.status;
  const label = [
    "resolved",
    "waiting",
    "declined",
    "deferred",
    "proposed",
  ].includes(item.status)
    ? status
    : item.progress || status;
  return (
    <span className="desk-state">
      <i aria-hidden="true" />
      {label}
    </span>
  );
}
function Actions({
  ticketAction,
  commands,
  change,
}: {
  ticketAction?: React.ReactNode;
  commands: string[];
  change: (value: string) => void;
}) {
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    function outside(event: Event) {
      if (menu.current && !menu.current.contains(event.target as Node))
        menu.current.open = false;
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
    };
  }, []);
  return (
    <details
      className="chatActions"
      ref={menu}
      onKeyDown={(e) => {
        if (e.key === "Escape" && menu.current) {
          menu.current.open = false;
          menu.current.querySelector("summary")?.focus();
        }
      }}
    >
      <summary aria-label="Conversation actions" title="Conversation actions">
        <Ellipsis size={19} />
      </summary>
      <div>
        {commands.map((x) => (
          <button
            type="button"
            key={x}
            onClick={() => {
              if (menu.current) menu.current.open = false;
              change(x);
            }}
          >
            {labels[x]}
          </button>
        ))}
        {ticketAction}
      </div>
    </details>
  );
}
function Composer({
  mode,
  select,
  commands,
  thread,
  team,
  path,
}: {
  mode: string;
  select: (value: string) => void;
  commands: string[];
  thread: Summary;
  team: boolean;
  path: string;
}) {
  const actor = useActor();
  const { token } = useSession();
  const cache = useQueryClient();
  const [draft, setDraft] = useState<Record<string, string>>({});
  const input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (mode !== "reply") input.current?.focus();
  }, [mode]);
  const value = draft[mode] ?? "";
  const action = useMutation({
    mutationFn: async () =>
      call(path, z.object({ id: z.string() }), team ? token : "", {
        body: value.trim(),
        ...(team ? { action: mode } : {}),
      }),
    onSuccess: () => {
      setDraft({ ...draft, [mode]: "" });
      if (input.current) input.current.style.height = "auto";
      select("reply");
    },
    onSettled: () =>
      cache.invalidateQueries({
        predicate: (q) =>
          [path, "/portal/mercury/threads", "tickets/"].some((p) =>
            String(q.queryKey[0]).startsWith(p),
          ),
      }),
  });
  if (team && actor.data?.capability === "preview")
    return (
      <p className="text-muted">
        Read-only preview. Sign in under Settings to reply.
      </p>
    );
  const privateNote = mode === "note";
  function submit(event: FormEvent) {
    event.preventDefault();
    if (value.trim() && !action.isPending && commands.includes(mode))
      action.mutate();
  }
  return (
    <form
      onSubmit={submit}
      onKeyDown={(e) => {
        if (
          (e.ctrlKey || e.metaKey) &&
          e.key === "Enter" &&
          !e.nativeEvent.isComposing
        ) {
          e.preventDefault();
          e.currentTarget.requestSubmit();
        }
      }}
      className={"replybox " + (privateNote ? "private" : "")}
    >
      {mode !== "reply" && (
        <div className="actionContext">
          {privateNote && <LockKeyhole size={13} />}
          <strong>{labels[mode]}</strong>
          <span>
            {privateNote ? "Team only" : "Visible to " + thread.author}
          </span>
          <button
            type="button"
            aria-label="Return to reply"
            disabled={action.isPending}
            onClick={() => select("reply")}
          >
            <X size={15} />
          </button>
        </div>
      )}
      <textarea
        ref={input}
        rows={1}
        maxLength={2400}
        required
        value={value}
        onChange={(e) => {
          setDraft({ ...draft, [mode]: e.target.value });
          e.target.style.height = "auto";
          e.target.style.height = e.target.scrollHeight + "px";
        }}
        disabled={action.isPending}
        placeholder={
          privateNote
            ? "Add context only the team should see…"
            : team
              ? "Write to " + thread.author + "…"
              : "Reply to Mercury engineering…"
        }
        aria-label={privateNote ? "Internal note" : "Message"}
      />
      <button
        type="submit"
        className="sendArrow"
        aria-label={
          privateNote
            ? "Save internal note"
            : mode === "reply"
              ? "Send message"
              : labels[mode]
        }
        title="Ctrl + Enter"
        disabled={!value.trim() || action.isPending || !commands.includes(mode)}
      >
        <ArrowUp size={18} aria-hidden="true" />
      </button>
      {action.error && <span role="alert">{action.error.message}</span>}
    </form>
  );
}
const guidance: Record<string, string> = {
  accepted:
    "Your idea is on the planning list. The team will let you know if work starts.",
  proposed: "Engineering will decide whether to plan this request.",
  deferred: "The team has deferred this request. You can still add context.",
  declined: "The team declined this request. See their decision below.",
  waiting: "Your turn. Reply with the details Mercury asked for.",
  resolved: "Closed. Reply here if you need more help.",
};
function CustomerUpdate({ item }: { item: z.infer<typeof history> }) {
  const query = useQueryClient();
  const confirm = useMutation({
    mutationFn: (fixed: boolean) =>
      call(
        portal + "/threads/" + item.id + "/confirmation",
        z.object({ id: z.string() }),
        "",
        { fixed, sequence: item.sequence },
      ),
    onSettled: () =>
      query.invalidateQueries({
        predicate: (q) => String(q.queryKey[0]).startsWith(portal + "/threads"),
      }),
  });
  const released = item.progress === "Fix available";
  const verify = item.can_confirm;
  const instruction =
    (!item.progress ||
    ["resolved", "waiting", "deferred", "declined", "proposed"].includes(
      item.status,
    )
      ? guidance[item.status]
      : undefined) ??
    (item.progress === "Reopened for engineering"
      ? "Mercury engineering will review your reply. Add any steps that still fail."
      : undefined) ??
    (released
      ? "The update is ready. Reply if you need help."
      : item.progress
        ? "You can wait here or add more details. We will update this request."
        : "Mercury engineering will reply here. You can add more details at any time.");
  return (
    <div className="customerNext" role="status">
      {verify ? (
        <>
          {" "}
          <p className="w-full">
            Try the same steps in Mercury, then tell us how it went.
          </p>
          <a
            href="/shop"
            target="_blank"
            rel="noopener"
            className="text-accent"
          >
            Try it in Mercury
          </a>
          <button
            disabled={confirm.isPending}
            onClick={() => confirm.mutate(true)}
          >
            Fixed for me
          </button>
          <button
            disabled={confirm.isPending}
            onClick={() => confirm.mutate(false)}
          >
            Still happening
          </button>
          {confirm.isError && (
            <span role="alert">
              Could not save. Refresh to see the latest update.
            </span>
          )}
        </>
      ) : (
        instruction
      )}
    </div>
  );
}

export function Conversation({
  context,
  ticketAction,
  id,
  team = false,
  onChange,
}: {
  context?: React.ReactNode;
  id: string;
  ticketAction?: React.ReactNode;
  team?: boolean;
  onChange?: (s: Summary) => void;
}) {
  const { token } = useSession();
  const path = team ? "/desk/" + id : portal + "/threads/" + id;
  const log = useQuery({
    queryKey: [path],
    queryFn: ({ signal }) =>
      call(path, history, team ? token : "", undefined, false, signal),
    refetchInterval: 2000,
    retry: false,
    staleTime: 0,
  });
  const item = log.data;
  const actor = useActor();
  const [mode, select] = useState("reply");
  const wrap = useRef<HTMLDivElement>(null),
    follow = useRef(true);
  const [missed, setMissed] = useState(false);
  const last = item?.messages.at(-1)?.id;
  useEffect(() => {
    const el = wrap.current;
    if (el && follow.current) el.scrollTop = el.scrollHeight;
    else if (el) setMissed(true);
  }, [last]);
  useEffect(() => {
    function visible() {
      if (item && !document.hidden) onChange?.(item);
    }
    visible();
    document.addEventListener("visibilitychange", visible);
    return () => document.removeEventListener("visibilitychange", visible);
  }, [item, onChange]);
  if (!item)
    return (
      <div role="status">{log.error?.message ?? "Opening conversation…"}</div>
    );
  const commands = ["reply"];
  const allowed =
    team && ["engineer", "demo"].includes(actor.data?.capability ?? "");
  if (team) {
    if (["open", "waiting"].includes(item.status)) commands.push("ask");
    if (allowed) {
      if (
        item.kind === "feature" &&
        ["proposed", "deferred"].includes(item.status)
      ) {
        commands.push("accept");
        if (item.status === "proposed") commands.push("defer");
        commands.push("decline");
      } else if (!["proposed", "deferred", "declined"].includes(item.status)) {
        commands.push(item.status === "resolved" ? "reopen" : "resolve");
      }
    }
    commands.push("note");
  }
  const groups: Record<string, string> = {
    verified: "Release verified",
    confirmed: "Customer confirmed",
    reopened: "Reopened by customer",
    accept: "Accepted for planning",
    defer: "Deferred",
    decline: "Declined",
    resolve: "Resolved",
    ask: "More detail requested",
    reopen: "Reopened",
  };
  return (
    <section className="discussion" aria-label="Conversation">
      <header>
        {team && actor.data && actor.data.capability !== "preview" && (
          <Actions
            ticketAction={ticketAction}
            commands={commands}
            change={select}
          />
        )}
        <div className="caseLabel">
          {team ? (
            <>
              <b>{item.author}</b> /{" "}
            </>
          ) : null}
          {labels[item.kind]}
        </div>
        <h2>{item.subject}</h2>
        <div className="switchline">
          <StatusLine item={item} />
          {team &&
            commands.includes("ask") &&
            !context &&
            item.sender === "customer" &&
            mode === "reply" && (
              <button className="quickAsk" onClick={() => select("ask")}>
                Ask for details
              </button>
            )}

          {log.isError ? (
            <button onClick={() => log.refetch()}>
              <RotateCw size={13} /> Reconnect
            </button>
          ) : null}
        </div>
        {team && context}
      </header>
      <div
        className="mailLog"
        role="log"
        ref={wrap}
        aria-label="Messages"
        aria-relevant="additions"
        tabIndex={0}
        onScroll={(e) => {
          const el = e.currentTarget;
          follow.current =
            el.scrollHeight - el.clientHeight - el.scrollTop < 34;
          if (follow.current) setMissed(false);
        }}
      >
        {item.messages.map((m) => {
          const customer = m.sender === "customer",
            own = team ? !customer : customer;
          const note = m.type === "note";
          return (
            <article
              key={m.id}
              className={
                (own ? "outbound" : "inbound") + (note ? " teamNote" : "")
              }
            >
              <div className="byline">
                <strong>
                  {customer
                    ? team
                      ? item.author
                      : "You"
                    : team
                      ? m.sender === "demo"
                        ? "Demo engineer"
                        : m.sender
                      : "Mercury engineering"}
                </strong>
                <time dateTime={m.created}>{time(m.created)}</time>
              </div>
              <div className="balloon">
                {note ? (
                  <strong className="block mb-1 text-xs">
                    Private · Team only
                  </strong>
                ) : (
                  groups[m.type] && (
                    <strong className="block mb-1">{groups[m.type]}</strong>
                  )
                )}
                <p>{m.body}</p>
              </div>
            </article>
          );
        })}
      </div>
      {missed && (
        <button
          className="moreMessages"
          onClick={() => {
            const el = wrap.current;
            if (el) el.scrollTop = el.scrollHeight;
            follow.current = true;
            setMissed(false);
          }}
        >
          Jump to latest ↓
        </button>
      )}
      {log.isError && <p role="alert">Updates paused. {log.error.message}</p>}
      {!team && <CustomerUpdate item={item} />}
      <Composer
        mode={mode}
        select={select}
        commands={commands}
        thread={item}
        team={team}
        path={path}
      />
    </section>
  );
}
