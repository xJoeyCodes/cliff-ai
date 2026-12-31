"use client";
import { DemoDecision } from "./demo-controls";
import { demo } from "./demo";
import { CliffCore } from "./core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { fetchRecord } from "./client";
import {
  useCallback,
  useRef,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { ChevronRight, RefreshCw, Search } from "lucide-react";
import { Account, ThemeButton, useSession } from "./workspace";
import {
  Button,
  Output,
  Notice,
  Loading,
  ReviewControls,
  Section,
  Status,
  Sections,
} from "./ui";
import "./records.css";
import { Decisions } from "./decisions";
import { History } from "./releases";
import { Observations, Checks, Findings } from "./observations";
import { RevisionEditor } from "./revision-editor";
import { Patch } from "./patch";
import { useActor, tests, release } from "./client";

import {
  useData as useRecord,
  ticket as ticketSchema,
  run as runSchema,
  review as reviewSchema,
  type Run,
  pretty,
  explain,
  active,
  pending,
} from "./client";
import { Begin, Cancel } from "./intents";
import { Timeline } from "./feed";
import "./activity.css";
import { Conversation, time } from "./conversation";
import { z } from "zod";
function Result<T>({
  query,
  children,
}: {
  query: UseQueryResult<T, Error>;
  children: (data: T) => ReactNode;
}) {
  if (query.isPending) return <Loading />;
  if (query.isError)
    return (
      <Notice title="Unable to load" retry={() => query.refetch()}>
        {query.error.message}
      </Notice>
    );
  return children(query.data);
}
function date(value: string) {
  return (
    <time dateTime={value} className="font-mono text-xs text-muted">
      {new Date(value).toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
      })}
    </time>
  );
}
function Row({
  path,
  id,
  label,
  state,
  created,
}: {
  path: string;
  id: string;
  label: string;
  state: string;
  created: string;
}) {
  return (
    <Link className="record" href={path}>
      <div className="min-w-0">
        <div className="truncate font-medium">{label}</div>
        <div className="mt-1 flex items-center gap-3">
          <code className="text-xs text-muted">{id.slice(0, 8)}</code>
          {date(created)}
        </div>
      </div>
      <Status value={state} />
      <ChevronRight className="text-muted" />
    </Link>
  );
}
function observePreference(refresh: () => void) {
  document.addEventListener("cliff-core-change", refresh);
  return () => document.removeEventListener("cliff-core-change", refresh);
}

function CorePreference() {
  // Hydrate with the static HTML value, then read the pre-paint preference.
  const still = useSyncExternalStore(
    observePreference,
    () => document.documentElement.hasAttribute("data-still"),
    () => false,
  );
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4">
      Keep Cliff Core still
      <input
        className="size-5! accent-accent"
        type="checkbox"
        checked={still}
        onChange={(event) => {
          const checked = event.currentTarget.checked;
          document.documentElement.toggleAttribute("data-still", checked);
          document.dispatchEvent(new Event("cliff-core-change"));
          try {
            localStorage.setItem("cliff.core", checked ? "still" : "auto");
          } catch {}
        }}
      />
    </label>
  );
}
type InboxPosition = {
  search: string;
  filter: string;
  offset: number;
  top: number;
};
const emptyInbox: InboxPosition = { search: "", filter: "", offset: 0, top: 0 };
function seenThreads(): Record<string, number> {
  try {
    const data = JSON.parse(
      window.localStorage.getItem("mercury.seen") ?? "{}",
    );
    return data && typeof data === "object" ? data : {};
  } catch {
    return {};
  }
}

function savedInbox(): InboxPosition {
  if (typeof window === "undefined") return emptyInbox;
  try {
    return (
      JSON.parse(sessionStorage.getItem("mercury.inbox") || "null") ??
      emptyInbox
    );
  } catch {
    return emptyInbox;
  }
}
function relativeDate(value: string) {
  const ago = Math.max(0, Date.now() - Date.parse(value));
  if (ago < 60000) return "Now";
  if (ago < 3600000) return Math.floor(ago / 60000) + "m ago";
  if (ago < 86400000) return Math.floor(ago / 3600000) + "h ago";
  if (ago < 604800000) return Math.floor(ago / 86400000) + "d ago";
  return new Date(value).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
  });
}
function mailboxState(m: import("./conversation").Summary) {
  if (["resolved", "declined"].includes(m.status)) return "Closed";
  if (m.status === "waiting") return "Waiting on customer";
  if (m.sender === "customer") return "Needs reply";
  if (m.can_confirm) return "Awaiting confirmation";
  if (m.progress) return m.progress;
  if (["proposed", "deferred"].includes(m.status)) return "Planning";
  return "Team replied";
}
function Mailbox({ selected }: { selected?: string }) {
  const [initial] = useState(savedInbox);
  const [search, find] = useState(initial.search);
  const [category, pick] = useState(initial.filter);
  const [offset, move] = useState(initial.offset);
  const [seen, remember] = useState<Record<string, number>>(() => {
    return seenThreads();
  });
  const listRef = useRef<HTMLDivElement>(null);
  const restored = useRef(false);
  const searchField = useRef<HTMLInputElement>(null);
  useEffect(() => {
    function focusSearch(e: KeyboardEvent) {
      if (
        e.key !== "/" ||
        e.isComposing ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.repeat ||
        e.defaultPrevented
      )
        return;
      if (
        e.target instanceof Element &&
        e.target.closest(
          "textarea,input,select,[contenteditable],[role=dialog]",
        )
      )
        return;
      const field = searchField.current;
      if (
        field?.getClientRects().length &&
        !document.querySelector("[role=dialog]")
      ) {
        e.preventDefault();
        field.focus();
        field.select();
      }
    }
    window.addEventListener("keydown", focusSearch);
    return () => window.removeEventListener("keydown", focusSearch);
  }, []);
  function clearInbox() {
    find("");
    pick("");
    move(0);
    if (listRef.current) listRef.current.scrollTop = 0;
    searchField.current?.focus();
  }
  function savePosition() {
    try {
      sessionStorage.setItem(
        "mercury.inbox",
        JSON.stringify({
          search,
          filter: category,
          offset,
          top: listRef.current?.scrollTop ?? 0,
        }),
      );
    } catch {
      return;
    }
  }
  useEffect(() => {
    try {
      sessionStorage.setItem(
        "mercury.inbox",
        JSON.stringify({
          search,
          filter: category,
          offset,
          top:
            search === initial.search &&
            category === initial.filter &&
            offset === initial.offset
              ? initial.top
              : 0,
        }),
      );
    } catch {
      return;
    }
  }, [search, category, offset, initial]);
  const feed = useRecord(
    "tickets?offset=" +
      offset +
      (search ? "&q=" + encodeURIComponent(search) : ""),
    z.array(ticketSchema),
    true,
  );
  const cache = useQueryClient();
  useEffect(() => {
    function sync() {
      remember(seenThreads());
    }
    window.addEventListener("mercury-read", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("mercury-read", sync);
      window.removeEventListener("storage", sync);
    };
  }, [selected]);
  useEffect(() => {
    const id = setInterval(() => {
      if (!document.hidden)
        void cache.invalidateQueries({
          predicate: (q) => String(q.queryKey[0]).startsWith("tickets?offset="),
        });
    }, 3000);
    return () => clearInterval(id);
  }, [cache]);
  return (
    <div className="inboxScroll" ref={listRef} onScroll={savePosition}>
      <div className="inboxFilters">
        <label>
          <Search size={16} />
          <input
            type="search"
            ref={searchField}
            aria-keyshortcuts="/"
            aria-label="Search inbox"
            placeholder="Search inbox  /"
            maxLength={160}
            value={search}
            onChange={(e) => {
              if (listRef.current) listRef.current.scrollTop = 0;
              move(0);
              find(e.target.value);
            }}
          />
        </label>
        <select
          value={category}
          aria-label="Inbox filter"
          onChange={(e) => {
            if (listRef.current) listRef.current.scrollTop = 0;
            move(0);
            pick(e.target.value);
          }}
        >
          <option value="">All tickets</option>
          <option value="unread">Unread</option>
          <option value="customer">Needs reply</option>
          <option value="waiting">Waiting on customer</option>
          <option value="engineering">Engineering work</option>
          <option value="feature">Feature requests</option>
          <option value="problem">Problems</option>
          <option value="question">Questions</option>
          <option value="feedback">Feedback</option>
          <option value="resolved">Resolved</option>
        </select>
        {(search || category || offset > 0) && (
          <button
            className="resetInbox"
            onClick={clearInbox}
            type="button"
            aria-label="Clear inbox filters"
          >
            Clear
          </button>
        )}
      </div>
      <Result query={feed}>
        {(items) => {
          const filtered = items
            .filter((t) => {
              const m = t.conversation;
              if (!category) return true;
              if (category === "unread")
                return (
                  m?.sender === "customer" &&
                  (seen[t.id] !== m.sequence || selected === t.id)
                );
              if (category === "customer")
                return m && mailboxState(m) === "Needs reply";
              if (category === "waiting") return m?.status === "waiting";
              if (category === "engineering")
                return (
                  !!m?.progress &&
                  !["resolved", "declined", "waiting"].includes(m.status)
                );
              return m?.kind === category || m?.status === category;
            })
            .sort((a, b) =>
              (b.conversation?.updated ?? b.created).localeCompare(
                a.conversation?.updated ?? a.created,
              ),
            );
          return (
            <>
              <div
                className="divide-y border-y"
                ref={(el) => {
                  if (el && !restored.current) {
                    restored.current = true;
                    const parent = el.closest<HTMLDivElement>(".inboxScroll");
                    if (parent)
                      parent.scrollTop =
                        search === initial.search &&
                        category === initial.filter &&
                        offset === initial.offset
                          ? initial.top
                          : 0;
                  }
                }}
              >
                {filtered.map((t) => {
                  const m = t.conversation;
                  return m ? (
                    <Link
                      key={t.id}
                      className="record envelope"
                      aria-current={selected === t.id ? "page" : undefined}
                      scroll={false}
                      onClick={savePosition}
                      data-unread={
                        (m.sender === "customer" &&
                          selected !== t.id &&
                          seen[t.id] !== m.sequence) ||
                        undefined
                      }
                      href={"/inbox/" + t.id}
                    >
                      <span className="initialChip" aria-hidden>
                        {m.author.slice(0, 1).toUpperCase()}
                      </span>
                      <div className="min-w-0">
                        <div className="fromLine">
                          <span className="block truncate">{m.author}</span>
                          <span
                            className="mailStage"
                            data-reply={
                              mailboxState(m) === "Needs reply" || undefined
                            }
                          >
                            {mailboxState(m)}
                          </span>
                        </div>
                        <strong className="block truncate text-sm">
                          {m.subject}
                        </strong>
                        <p className="truncate text-muted">
                          {m.sender === "customer" ? "" : "Team: "}
                          {m.last}
                        </p>
                      </div>
                      <div className="mailTag">
                        {m.sender === "customer" &&
                          selected !== t.id &&
                          seen[t.id] !== m.sequence && (
                            <span className="sr-only">Unread</span>
                          )}
                        <time title={time(m.updated)} dateTime={m.updated}>
                          {relativeDate(m.updated)}
                        </time>
                      </div>
                    </Link>
                  ) : (
                    <Row
                      key={t.id}
                      id={t.id}
                      label={t.description}
                      path={"/inbox/" + t.id}
                      state={t.investigations.at(-1)?.state ?? "received"}
                      created={t.created}
                    />
                  );
                })}
              </div>
              {!filtered.length && (
                <div className="py-10 text-muted">
                  {search || category
                    ? "No matches on this page."
                    : "Your inbox is clear. New Mercury requests will appear here."}
                </div>
              )}
              <div className="mt-4 flex gap-4">
                {offset > 0 && (
                  <Button onClick={() => move(offset - 100)}>Previous</Button>
                )}
                {items.length === 100 && (
                  <Button onClick={() => move(offset + 100)}>Next</Button>
                )}
              </div>
            </>
          );
        }}
      </Result>
    </div>
  );
}
function List({ area }: { area: string }) {
  const [term, setTerm] = useState("");
  const [search, apply] = useState("");
  const [filter, setFilter] = useState("");
  const [offset, move] = useState(0);
  const path =
    "tickets?offset=" +
    offset +
    (search ? "&q=" + encodeURIComponent(search) : "") +
    "&queue=" +
    area;
  const feed = useRecord(path, z.array(ticketSchema), true, true);
  return (
    <>
      <form
        className="filters"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          move(0);
          apply(term.trim());
          setFilter("");
        }}
      >
        <label className="flex items-center gap-2 border rounded-control bg-surface min-w-0 px-3">
          <Search />
          <input
            type="search"
            aria-label="Find tickets"
            className="min-w-0 border-0!"
            maxLength={160}
            placeholder="Search by description or ID"
            value={term}
            onChange={(e) => {
              setTerm(e.target.value);
              if (!e.target.value) {
                apply("");
                move(0);
              }
            }}
          />
        </label>
        <Button variant="outline">Search</Button>
        <select
          aria-label="Status on current page"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          <option value="">All statuses on page</option>
          {Array.from(
            new Set([
              ...(feed.data ?? []).flatMap((t) =>
                t.investigations.map((r) => r.state),
              ),
              filter,
            ]),
          )
            .filter(Boolean)
            .map((state) => (
              <option key={state} value={state}>
                {pretty(state)}
              </option>
            ))}
        </select>
      </form>
      <Result query={feed}>
        {(items) => {
          const rows = items
            .flatMap<{
              label: string;
              path: string;
              id: string;
              state: string;
              created: string;
            }>((t) => {
              const runs = t.investigations
                .slice()
                .sort((a, b) => b.created.localeCompare(a.created));
              return runs
                .filter((r) =>
                  area === "reviews"
                    ? [pending, "approved"].includes(r.state)
                    : !!r.scope,
                )
                .map((r) => ({
                  ...r,
                  label:
                    area === "reviews"
                      ? "Patch review · " +
                        (t.conversation?.subject || t.description)
                      : t.description,
                  path: "/" + area + "/" + r.id,
                }));
            })
            .filter((r) => !filter || r.state === filter);
          return (
            <>
              {rows.length ? (
                <div className="divide-y border-y">
                  {rows.map((row) => (
                    <Row {...row} key={row.id} />
                  ))}
                </div>
              ) : (
                <Notice
                  title={
                    filter || search
                      ? "No matches"
                      : area === "reviews"
                        ? "No repairs waiting on a decision or release"
                        : "No " + area + " records"
                  }
                >
                  {filter || search ? (
                    <Button
                      onClick={() => {
                        move(0);
                        apply("");
                        setTerm("");
                        setFilter("");
                      }}
                    >
                      Clear filters
                    </Button>
                  ) : (
                    <Link href="/inbox" className="text-accent">
                      Open inbox
                    </Link>
                  )}
                </Notice>
              )}
              <div className="mt-6 flex justify-between">
                {offset > 0 && (
                  <Button onClick={() => move(offset - 100)}>Previous</Button>
                )}
                {items.length === 100 && (
                  <Button onClick={() => move(offset + 100)}>Next</Button>
                )}
              </div>
            </>
          );
        }}
      </Result>
    </>
  );
}
function DeleteTicket({ id }: { id: string }) {
  const { token } = useSession();
  const router = useRouter();
  const cache = useQueryClient();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function remove() {
    if (
      pending ||
      !window.confirm(
        "Delete this ticket from the engineering inbox and customer portal? This cannot be undone in the app. Engineering history is retained.",
      )
    )
      return;
    setPending(true);
    try {
      await fetchRecord(
        "tickets/" + id,
        z.object({ id: z.string(), state: z.literal("deleted") }),
        token,
        undefined,
        undefined,
        "DELETE",
      );
      await cache.cancelQueries({
        predicate: (q) => String(q.queryKey[0]).startsWith("tickets"),
      });
      cache.removeQueries({ queryKey: ["tickets/" + id] });
      await cache.invalidateQueries();
      router.replace("/inbox");
    } catch (e) {
      setError(
        e instanceof Error && "status" in e && e.status === 409
          ? "Finish or cancel active work and decide any pending reviews before deleting."
          : "Could not delete this ticket. Refresh and try again.",
      );
      setPending(false);
    }
  }
  return (
    <div className="ticketRemoval">
      <button
        className="btn text-[13px]"
        style={{ color: "var(--danger, #b64040)" }}
        disabled={pending}
        onClick={remove}
      >
        {pending ? "Deleting..." : "Delete ticket"}
      </button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
function Work({
  item,
  thread,
}: {
  item: import("./client").Ticket;
  thread: import("./conversation").Summary;
}) {
  const latest = item.investigations.at(-1);
  const run = latest?.scope ? latest : undefined;
  const actor = useActor();
  const checks = useRecord(
    "investigations/" + run?.id + "/tests",
    tests,
    !!run && actor.data?.capability === "engineer",
    run?.state === "running",
  );
  const [show, expand] = useState(false);
  const state = run?.state ?? "";
  const decision = ["proposed", "deferred"].includes(thread.status);
  const closed = ["resolved", "declined"].includes(thread.status);
  const waiting = thread.status === "waiting";
  const review = state === pending || state === "approved";
  const done = state === "verified";
  const engineer = actor.data?.capability === "engineer";
  const versions = useRecord(
    "releases",
    z.array(release),
    !!run &&
      engineer &&
      (done || ["rolled_back", "release_failed", "releasing"].includes(state)),
    state === "releasing",
  );
  const releaseFor = (key: string) => versions.data?.find((v) => v.run === key);
  const releasePath = (key: string) =>
    releaseFor(key) ? "/releases/" + releaseFor(key)?.id : "/releases";
  const revisable = state === "repair_validation_failed";
  const returned = done && thread.sender === "customer" && !closed;
  const actionLabel = "Start investigation";

  const working = active.has(state) || state === "releasing";
  const destination = review || revisable ? "/reviews/" : "/investigations/";
  const steps = checks.data?.map((r) => r.observation);
  const regression = steps?.findLast(
    (r) => r.operation === "run_regression_test",
  );
  const suite = steps?.findLast((r) => r.operation === "run_existing_tests");
  const next = decision
    ? "Decide on this request"
    : closed
      ? "Closed"
      : waiting
        ? "Waiting for customer"
        : returned
          ? "Investigate again"
          : working
            ? "Follow progress"
            : done
              ? "Check customer response"
              : state === pending
                ? "Review change"
                : state === "approved"
                  ? "Review release"
                  : state === "repair_validation_failed"
                    ? "Inspect failed checks"
                    : actionLabel;
  const launch =
    !decision &&
    !closed &&
    !waiting &&
    !working &&
    !review &&
    (!done || returned) &&
    !revisable;
  return (
    <div className="runStrip">
      <div className="runAction">
        <span>
          {waiting || (done && thread.can_confirm) ? "Customer" : "Next"}
        </span>
        {decision ? (
          <button
            onClick={(e) => {
              const menu = e.currentTarget
                .closest("header")
                ?.querySelector("details");
              if (menu) {
                menu.open = true;
                menu.querySelector("button")?.focus();
              }
            }}
          >
            Decide on request
          </button>
        ) : !closed && !waiting && run && !launch ? (
          done ? (
            <strong>{next}</strong>
          ) : (review || revisable) && !engineer ? (
            <Link href="/settings">Sign in for review</Link>
          ) : state === "releasing" && engineer ? (
            <Link href={releasePath(run.id)}>Follow release</Link>
          ) : (
            <Link href={destination + run.id}>{next}</Link>
          )
        ) : launch && !engineer ? (
          <Link href="/settings">Engineer sign-in</Link>
        ) : launch ? (
          <button aria-expanded={show} onClick={() => expand(!show)}>
            {next}
          </button>
        ) : (
          <strong>{next}</strong>
        )}
        <button
          type="button"
          className="workToggle"
          aria-expanded={show}
          onClick={() => expand(!show)}
        >
          {show ? "Hide details" : "Engineering details"}
        </button>
      </div>
      {run && (
        <div className="latestRun" aria-label="Latest checks">
          <Link href={"/investigations/" + run.id}>
            {run.scope} / {pretty(run.state)}
          </Link>
          {checks.isError && <span>Check results unavailable</span>}
          {regression && (
            <span data-check={regression.exit_code === 0 ? "passed" : "failed"}>
              Regression {regression.exit_code === 0 ? "passed" : "failed"}
            </span>
          )}
          {suite && (
            <span data-check={suite.exit_code === 0 ? "passed" : "failed"}>
              Suite {suite.exit_code === 0 ? "passed" : "failed"}
            </span>
          )}
          {state === "approved" && <span>Release requires an engineer</span>}
          {done && engineer && (
            <Link href={releasePath(run.id)}>Verified release</Link>
          )}
        </div>
      )}
      {show && (
        <aside className="workbench">
          <strong>Mercury / @{thread.author}</strong>
          {decision ? (
            <p>
              Use the conversation menu to accept, defer or decline. Planning
              does not authorize release.
            </p>
          ) : launch && engineer ? (
            <Begin ticket={item} />
          ) : launch ? (
            <p>Sign in with an engineer token in Settings to choose a scope.</p>
          ) : (
            <p>{explain(state)}</p>
          )}
          {item.investigations
            .filter((r) => r.scope)
            .map((r) => (
              <div className="runLinks" key={r.id}>
                <Link href={"/investigations/" + r.id}>
                  {r.scope} / {pretty(r.state)}
                </Link>
                {engineer &&
                  [
                    pending,
                    "approved",
                    "verified",
                    "repair_validation_failed",
                    "rejected",
                    "invalidated",
                  ].includes(r.state) && (
                    <Link href={"/reviews/" + r.id}>Review</Link>
                  )}
                {engineer &&
                  [
                    "verified",
                    "releasing",
                    "rolled_back",
                    "release_failed",
                  ].includes(r.state) && (
                    <Link href={releasePath(r.id)}>Releases</Link>
                  )}
              </div>
            ))}
        </aside>
      )}
    </div>
  );
}
function TicketView({ id }: { id: string }) {
  const identity = useActor();
  const markSeen = useCallback((thread: import("./conversation").Summary) => {
    if (document.hidden) return;
    const read = seenThreads();
    if (read[thread.id] === thread.sequence) return;
    try {
      localStorage.setItem(
        "mercury.seen",
        JSON.stringify({ ...read, [thread.id]: thread.sequence }),
      );
    } catch {
      return;
    }
    window.dispatchEvent(new Event("mercury-read"));
  }, []);
  const ticket = useRecord("tickets/" + id, ticketSchema, true, true);
  return (
    <Result query={ticket}>
      {(item) => (
        <>
          {item.conversation ? (
            <>
              <div className="teamCase">
                <div className="teamMail">
                  <Conversation
                    context={
                      <Work key={id} item={item} thread={item.conversation!} />
                    }
                    team
                    key={id}
                    id={id}
                    onChange={markSeen}
                    ticketAction={
                      identity.data?.capability === "engineer" ? (
                        <DeleteTicket id={item.id} />
                      ) : null
                    }
                  />
                </div>
              </div>
            </>
          ) : (
            <>
              <Section title="Customer report">
                <p className="whitespace-pre-wrap text-[15px]">
                  {item.description}
                </p>
              </Section>
              <Begin ticket={item} />
              {identity.data?.capability === "engineer" && (
                <DeleteTicket id={item.id} />
              )}
            </>
          )}
          {!item.conversation && (
            <Section title="Investigations">
              {item.investigations.map((run) => (
                <Row
                  key={run.id}
                  {...run}
                  label={run.scope || "Triage"}
                  path={"/investigations/" + run.id}
                />
              ))}
            </Section>
          )}
        </>
      )}
    </Result>
  );
}

function CandidateChecks({
  id,
  revision,
  simulated,
  verified,
  stage,
}: {
  id: string;
  revision: string;
  simulated: boolean;
  verified: boolean;
  stage: string;
}) {
  const testsForRun = useRecord(
    "investigations/" + id + "/tests",
    tests,
    true,
    true,
  );
  const bound = testsForRun.data
    ?.map((row) => row.observation)
    .filter((event) => event.candidate === revision);
  const cases = [
    ["Regression", "run_regression_test"],
    ["Existing suite", "run_existing_tests"],
  ];
  return (
    <section className="candidateChecks" aria-label="Candidate checks">
      <div>
        <strong>
          Candidate <code title={revision}>{revision.slice(0, 10)}</code>
        </strong>
        <span>
          {simulated
            ? "Simulation"
            : verified
              ? "Evidence verified"
              : "Checks incomplete"}
        </span>
      </div>
      {testsForRun.isError ? (
        <button onClick={() => testsForRun.refetch()}>
          Retry loading checks
        </button>
      ) : (
        cases.map(([name, operation]) => {
          const event = bound?.findLast(
            (event) => event.operation === operation,
          );
          const result = testsForRun.isPending
            ? "Loading"
            : !event
              ? "No result"
              : event.exit_code === 0 && event.classification === "ok"
                ? "Passed"
                : event.classification === "assertion_failed" ||
                    event.classification === "test_failed"
                  ? "Failed"
                  : "Check output";
          return (
            <div key={operation}>
              <span>{name}</span>
              <strong data-result={result}>{result}</strong>
            </div>
          );
        })
      )}
      <p>
        {simulated
          ? "Illustrative checks. Live authorization is disabled."
          : stage === "approved"
            ? "Approved. Release requires a separate decision."
            : stage === pending
              ? "Inspect the diff and checks below. Approving this revision leaves Mercury unchanged."
              : pretty(stage)}
      </p>
    </section>
  );
}
function Diagnosis({
  id,
  simulated,
}: {
  id: string;
  simulated?: boolean | null;
}) {
  const review = useRecord(
    "investigations/" + id + "/review",
    reviewSchema,
    true,
    true,
  );
  return (
    <Result query={review}>
      {({ report, change, verified, stage }) => (
        <>
          {report.provider === "engineer" && (
            <Section title="Engineer revision">
              This run checks a human edit against the frozen customer case. The
              proposal and earlier results are in the ticket history.
            </Section>
          )}
          {report.triage && (
            <Section title="Expected and observed">
              <p>Expected: {report.triage.expected}</p>
              <p>Observed: {report.triage.observed}</p>
            </Section>
          )}
          {report.observations?.length ? (
            <Section title="Reproduction on baseline">
              {report.observations.map((ref) => (
                <Output
                  key={ref.id}
                  title={"#" + ref.id + " / " + pretty(ref.tool)}
                >
                  {ref.result ?? "No output"}
                </Output>
              ))}
            </Section>
          ) : null}
          <Section title="Proposed cause">
            {report.proposed_causes.map((finding, i) => (
              <p key={i}>
                {finding.cause}{" "}
                <code className="inline-block rounded bg-surface px-1.5 font-mono text-[13px]">
                  {finding.path}
                </code>
                {finding.source !== undefined &&
                  finding.observation !== undefined && (
                    <span className="block text-xs text-muted">
                      Source #{finding.source} / observation #
                      {finding.observation}
                    </span>
                  )}
              </p>
            ))}
          </Section>
          <CandidateChecks
            id={id}
            revision={change.revision}
            verified={verified}
            stage={stage}
            simulated={simulated !== false || report.execution !== "live"}
          />
          <details className="testLedger" open>
            <summary>
              Validation output ({report.validation?.length ?? 0})
            </summary>
            {report.validation?.length ? (
              report.validation.map((ref) => (
                <Output
                  key={ref.id}
                  title={"#" + ref.id + " / " + pretty(ref.tool)}
                >
                  {ref.result ?? "No output"}
                </Output>
              ))
            ) : (
              <p>No recorded output for this attempt.</p>
            )}
          </details>
        </>
      )}
    </Result>
  );
}
function ReviewView({
  id,
  simulated,
}: {
  id: string;
  simulated?: boolean | null;
}) {
  const review = useRecord(
    "investigations/" + id + "/review",
    reviewSchema,
    true,
    true,
  );
  const [expanded, expand] = useState(false);
  const [editing, setEditing] = useState(false);
  const [seen, inspect] = useState("");
  return (
    <Result query={review}>
      {(value) => {
        const { report, change, verified } = value;
        return (
          <div className="min-w-0">
            <Section title="Proposed repair">
              {report.proposed_edits.map((edit, i) => (
                <div key={i}>
                  <p>{edit.summary}</p>
                  <p className="mt-2 text-muted">Risk · {edit.risk}</p>
                </div>
              ))}
              <div className="reviewPatch">
                <p className="mb-2 text-sm text-muted">
                  Current code (−) and proposed code (+)
                </p>
                <Patch diff={change.diff} />
              </div>
              {!demo && (
                <div className="justify-self-start">
                  <ReviewControls
                    expanded={expanded}
                    onInspect={() => {
                      inspect(
                        [
                          change.proof,
                          change.digest,
                          change.revision,
                          change.baseline,
                        ].join(":"),
                      );
                      setEditing(false);
                      expand(!expanded);
                    }}
                  />
                </div>
              )}
              {change.status === "superseded" && (
                <p role="status">
                  Replaced by an engineer revision. Open ticket history for the
                  latest run.
                </p>
              )}
              {expanded && (
                <>
                  <RevisionEditor
                    key={[
                      change.proof,
                      change.digest,
                      change.revision,
                      change.baseline,
                    ].join(":")}
                    id={id}
                    binding={change}
                    setEditing={setEditing}
                    editable={
                      simulated === false &&
                      change.status === "pending" &&
                      !value.decision &&
                      [pending, "repair_validation_failed"].includes(
                        value.stage,
                      )
                    }
                  />
                </>
              )}
            </Section>

            <details className="identityPanel">
              <summary>Full revision and evidence IDs</summary>
              <div className="py-4">
                <p>
                  {verified ? "Evidence verified" : "Review checks incomplete"}
                </p>
                <dl className="grid min-w-0 gap-4">
                  {Object.entries({
                    Baseline: change.baseline,
                    Candidate: change.revision,
                    "Patch digest": change.digest,
                    "Evidence proof": change.proof,
                  }).map(([label, value]) => (
                    <div key={label}>
                      <dt className="text-muted text-[13px]">{label}</dt>
                      <dd className="mt-1 break-all font-mono text-[13px]">
                        {value || "Unavailable"}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            </details>
            {editing ? (
              <p role="status">
                Close the editor to review the saved candidate or test your
                draft first.
              </p>
            ) : simulated === false && report.execution === "live" ? (
              <Decisions
                id={id}
                value={value}
                inspected={
                  seen ===
                  [
                    change.proof,
                    change.digest,
                    change.revision,
                    change.baseline,
                  ].join(":")
                    ? change.proof
                    : ""
                }
              />
            ) : demo ? (
              <DemoDecision
                key={change.revision}
                id={id}
                stage={value.stage}
                change={change}
              />
            ) : (
              <p className="mt-4">Simulations cannot authorize changes.</p>
            )}
          </div>
        );
      }}
    </Result>
  );
}
function Report({ item, review }: { item: Run; review: boolean }) {
  const actor = useActor();
  const source = useRecord("tickets/" + item.ticket, ticketSchema);
  const hasProposal =
    actor.data?.capability === "engineer" &&
    (item.state === pending ||
      [
        "repair_validation_failed",
        "approved",
        "rejected",
        "invalidated",
        "releasing",
        "verified",
        "rolled_back",
        "release_failed",
        "recovery_failed",
      ].includes(item.state));
  if (review)
    return (
      <div className="repairDesk">
        <div className="reviewIntro">
          <CliffCore state={item.state} stage={item.stage} />
          <div>
            <h2>Code review</h2>
            <p>
              {item.simulated && <span>Simulated execution</span>}{" "}
              {pretty(item.state)}
            </p>
          </div>
          <Link href={"/investigations/" + item.id}>Open investigation →</Link>
        </div>
        <Result query={source}>
          {(ticket) => (
            <p className="my-4 whitespace-pre-wrap">{ticket.description}</p>
          )}
        </Result>
        {hasProposal ? (
          <ReviewView id={item.id} simulated={item.simulated} />
        ) : (
          <p>This run has no change ready for review.</p>
        )}
      </div>
    );
  return (
    <div className="caseLayout">
      <div className="min-w-0">
        <div className="runSummary">
          <CliffCore state={item.state} stage={item.stage} />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3" role="status">
              <Status value={item.state} />
              {item.simulated && (
                <span className="text-[13px] font-medium text-[var(--warning)]">
                  Simulated execution
                </span>
              )}
            </div>
            <p
              className="mt-1 text-muted"
              role={item.state.includes("failed") ? "alert" : undefined}
            >
              {explain(item.state, item.reason)}
            </p>
          </div>
          <Cancel item={item} />
        </div>
        {hasProposal && (
          <Link className="openProposal" href={"/reviews/" + item.id}>
            Open code review →
          </Link>
        )}
        {item.scope && <Timeline key={item.id} item={item} />}
        <Sections
          items={{
            Overview: (
              <>
                <Section title="Original ticket">
                  <Result query={source}>
                    {(ticket) => (
                      <p className="whitespace-pre-wrap text-[15px]">
                        {ticket.description}
                      </p>
                    )}
                  </Result>
                  <Link
                    className="justify-self-start text-[13px] text-accent"
                    href={"/inbox/" + item.ticket}
                  >
                    View ticket history
                  </Link>
                </Section>
                {item.stage &&
                  item.stage !== item.state &&
                  !review &&
                  !item.reason && (
                    <Section title="Last recorded stage">
                      {item.stage.replaceAll("_", " ")}
                    </Section>
                  )}
                {item.reason && item.state !== "investigation_failed" && (
                  <Section title="Reason">
                    {item.reason.replaceAll("_", " ")}
                  </Section>
                )}
                {hasProposal ? (
                  <Diagnosis id={item.id} simulated={item.simulated} />
                ) : (
                  actor.data?.capability === "engineer" &&
                  item.scope &&
                  item.stage && <Findings id={item.id} />
                )}
              </>
            ),
            ...(actor.data?.capability === "engineer"
              ? {
                  Evidence: <Observations id={item.id} />,
                  Tests: <Checks id={item.id} />,
                }
              : {}),
          }}
        />
      </div>
      <aside className="context">
        <h2>Context</h2>
        {item.usage &&
          Object.entries(item.usage).map(([name, value]) => (
            <div key={name} className="flex flex-wrap justify-between gap-1">
              <span className="capitalize text-muted">{pretty(name)}</span>
              <code>{value}</code>
            </div>
          ))}
        <div>
          <span className="text-[13px] text-muted">Scope</span>
          <p className="capitalize">{item.scope || "Unassigned"}</p>
        </div>
        <div>
          <span className="text-[13px] text-muted">Created</span>
          <div>{date(item.created)}</div>
        </div>
        <div>
          <span className="text-[13px] text-muted">Investigation ID</span>
          <div>
            <code>{item.id}</code>
          </div>
        </div>
      </aside>
    </div>
  );
}
function Investigation({ id, review }: { id: string; review: boolean }) {
  const run = useRecord("investigations/" + id, runSchema, true, true);
  return (
    <Result query={run}>
      {(item) => <Report item={item} review={review} />}
    </Result>
  );
}
export function Records({ area, id }: { area: string; id?: string }) {
  const { token } = useSession();
  const cache = useQueryClient();
  return (
    <div
      className={
        area === "inbox"
          ? "records withDesk" + (id ? " hasThread" : "")
          : "records"
      }
    >
      <header className="flex items-center justify-between gap-4">
        <h1 className="min-w-0 truncate">
          {area === "inbox" ? (
            "Inbox"
          ) : id ? (
            <>
              {area.slice(0, -1)}{" "}
              <span className="shortReference">#{id.slice(0, 8)}</span>
            </>
          ) : (
            area
          )}
        </h1>
        {token && area !== "settings" && (
          <Button
            variant="icon"
            aria-label="Refresh records"
            onClick={() => cache.invalidateQueries()}
          >
            <RefreshCw />
          </Button>
        )}
      </header>
      {area === "settings" ? (
        <>
          <Section title="Appearance">
            <div className="flex items-center justify-between">
              Switch between Stone and Obsidian
              <ThemeButton />
            </div>
            <CorePreference />
          </Section>
          <Section title="Workspace access">
            <div className="justify-self-start">
              <Account />
            </div>
          </Section>
        </>
      ) : !token ? (
        <Notice title="Sign in to view this workspace">
          <p className="mb-4">
            Use your Cliff operator token to access {area}.
          </p>
          <Account />
        </Notice>
      ) : area === "releases" ? (
        <History id={id} />
      ) : area === "inbox" ? (
        <div className={"mailSplit" + (id ? " selected" : "")}>
          <aside aria-label="Ticket list">
            <Mailbox selected={id} />
          </aside>
          {id && (
            <div className="threadView">
              <Link className="backInbox" href="/inbox" scroll={false}>
                Back to inbox
              </Link>
              <TicketView key={id} id={id} />
            </div>
          )}
        </div>
      ) : !id ? (
        <>
          <p className="my-4 text-muted">
            {area === "reviews"
              ? "Compare the proposed code with the current version and decide whether to accept the change."
              : "Trace the report, reproduction steps, evidence and test results."}
          </p>
          <List key={area} area={area} />
        </>
      ) : (
        <Investigation id={id} review={area === "reviews"} />
      )}
    </div>
  );
}
