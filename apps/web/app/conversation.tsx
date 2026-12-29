"use client";
import { useRef, useState, useEffect, FormEvent } from "react";
import { z } from "zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUp, LockKeyhole, RotateCw } from "lucide-react";
import { useSession } from "./workspace";
import { useActor } from "./client";
import "./channels.css";

export const info = z.object({
  id: z.string(),
  subject: z.string(),
  kind: z.string(),
  status: z.string(),
  updated: z.string(),
  author: z.string(),
  last: z.string(),
  sender: z.string(),
  sequence: z.number(),
  progress: z.string().nullable(),
});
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
  const res = await fetch("/api" + path, {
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
  return (
    <span className="desk-state">
      <i /> {status}
      {item.progress && item.status !== "resolved" && <> · {item.progress}</>}
    </span>
  );
}
function Composer({
  thread,
  team,
  path,
}: {
  thread: Summary;
  team: boolean;
  path: string;
}) {
  const actor = useActor();
  const { token } = useSession();
  const cache = useQueryClient();
  const [mode, select] = useState("reply"),
    [draft, setDraft] = useState<Record<string, string>>({});
  const [feedback, result] = useState("");
  const value = draft[mode] ?? "";
  const commands = ["reply"];
  const allowed =
    team && ["engineer", "demo"].includes(actor.data?.capability ?? "");
  if (team) {
    if (["open", "waiting"].includes(thread.status)) commands.push("ask");
    if (allowed) {
      if (
        thread.kind === "feature" &&
        ["proposed", "deferred"].includes(thread.status)
      ) {
        commands.push("accept");
        if (thread.status === "proposed") commands.push("defer");
        commands.push("decline");
      } else if (
        !["proposed", "deferred", "declined"].includes(thread.status)
      ) {
        commands.push(thread.status === "resolved" ? "reopen" : "resolve");
      }
    }
    commands.push("note");
  }
  const action = useMutation({
    mutationFn: async () =>
      call(path, z.object({ id: z.string() }), team ? token : "", {
        body: value.trim(),
        ...(team ? { action: mode } : {}),
      }),
    onSuccess: () => {
      setDraft({ ...draft, [mode]: "" });
      result(mode === "note" ? "Internal note saved" : "Message sent");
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
      {team && (
        <div className="replyChoices">
          <select
            value={mode}
            aria-label="Message type"
            disabled={action.isPending}
            onChange={(e) => {
              select(e.target.value);
              result("");
              action.reset();
            }}
          >
            {commands.map((x) => (
              <option key={x} value={x}>
                {labels[x]}
              </option>
            ))}
          </select>
          <span>
            {privateNote ? (
              <>
                <LockKeyhole size={14} /> Team only
              </>
            ) : (
              "Visible to " + thread.author
            )}
          </span>
        </div>
      )}
      {["accept", "defer", "decline"].includes(mode) && (
        <p className="decision-hint">
          Explain the product decision to the customer. A separate engineering
          review is required to ship code.
        </p>
      )}
      <textarea
        maxLength={2400}
        required
        value={value}
        onChange={(e) => {
          setDraft({ ...draft, [mode]: e.target.value });
          result("");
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
      <div className="sendrow">
        <span role="status">
          {action.error ? (
            <span role="alert">{action.error.message}</span>
          ) : (
            feedback || "Ctrl + Enter to send"
          )}
        </span>
        <button
          className="btn primary"
          disabled={
            !value.trim() || action.isPending || !commands.includes(mode)
          }
        >
          {action.isPending
            ? "Sending…"
            : privateNote
              ? "Save note"
              : mode === "reply"
                ? "Send"
                : labels[mode]}{" "}
          <ArrowUp size={15} />
        </button>
      </div>
    </form>
  );
}
export function Conversation({
  id,
  team = false,
  onChange,
}: {
  id: string;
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
    if (item) onChange?.(item);
  }, [item, onChange]);
  if (!item)
    return (
      <div role="status">{log.error?.message ?? "Opening conversation…"}</div>
    );
  const groups: Record<string, string> = {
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
        <div className="caseLabel">
          {labels[item.kind]} <span> · #{id.slice(0, 8)}</span>
        </div>
        <h2>{item.subject}</h2>
        <div className="switchline">
          <StatusLine item={item} />
          {log.isError ? (
            <button onClick={() => log.refetch()}>
              <RotateCw size={13} /> Reconnect
            </button>
          ) : (
            <span>Updates automatically</span>
          )}
        </div>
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
      <Composer thread={item} team={team} path={path} />
    </section>
  );
}
