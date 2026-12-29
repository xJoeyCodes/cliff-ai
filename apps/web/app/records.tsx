"use client";
import { CliffCore } from "./core";
import Link from "next/link";
import { useState, useSyncExternalStore, type ReactNode } from "react";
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
import { Patch } from "./patch";
import { useActor } from "./client";

import {
  useData as useRecord,
  ticket as ticketSchema,
  run as runSchema,
  review as reviewSchema,
  type Run,
  pretty,
  explain,
  pending,
} from "./client";
import { Begin, Cancel } from "./intents";
import { Timeline } from "./feed";
import "./activity.css";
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
function List({ area }: { area: string }) {
  const [term, setTerm] = useState("");
  const [search, apply] = useState("");
  const [filter, setFilter] = useState("");
  const [offset, move] = useState(0);
  const path =
    "tickets?offset=" +
    offset +
    (search ? "&q=" + encodeURIComponent(search) : "") +
    (area === "inbox" ? "" : "&queue=" + area);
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
              if (area === "inbox")
                return [
                  {
                    id: t.id,
                    state: runs[0]?.state ?? "received",
                    label: t.description,
                    created: t.created,
                    path: "/inbox/" + t.id,
                  },
                ];
              return runs
                .filter((r) =>
                  area === "reviews"
                    ? [pending, "approved"].includes(r.state)
                    : !!r.scope,
                )
                .map((r) => ({
                  ...r,
                  label: t.description,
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
                    <Link
                      href={area === "inbox" ? "/" : "/inbox"}
                      className="text-accent"
                    >
                      {area === "inbox" ? "New ticket" : "Open inbox"}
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
function TicketView({ id }: { id: string }) {
  const ticket = useRecord("tickets/" + id, ticketSchema, true);
  return (
    <Result query={ticket}>
      {(item) => (
        <>
          <Section title="Customer report">
            <p className="whitespace-pre-wrap text-[15px]">
              {item.description}
            </p>
          </Section>
          <Begin ticket={item} />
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
  const [seen, inspect] = useState("");
  return (
    <Result query={review}>
      {(value) => {
        const { report, change, verified } = value;
        return (
          <div className="min-w-0">
            {report.triage && (
              <Section title="Expected and observed">
                <p>Expected ? {report.triage.expected}</p>
                <p>Observed ? {report.triage.observed}</p>
              </Section>
            )}
            {report.observations?.length ? (
              <Section title="Reproduction on baseline">
                {report.observations.map((ref) => (
                  <Output
                    key={ref.id}
                    title={"#" + ref.id + " ? " + pretty(ref.tool)}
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
                        Source #{finding.source} ? observation #
                        {finding.observation}
                      </span>
                    )}
                </p>
              ))}
            </Section>
            <Section title="Proposed repair">
              {report.proposed_edits.map((edit, i) => (
                <div key={i}>
                  <p>{edit.summary}</p>
                  <p className="mt-2 text-muted">Risk · {edit.risk}</p>
                </div>
              ))}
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
                    expand(!expanded);
                  }}
                />
              </div>
              {expanded && <Patch diff={change.diff} />}
            </Section>
            {report.validation?.length ? (
              <Section title="Candidate validation">
                {report.validation.map((ref) => (
                  <Output
                    key={ref.id}
                    title={"#" + ref.id + " ? " + pretty(ref.tool)}
                  >
                    {ref.result ?? "No output"}
                  </Output>
                ))}
              </Section>
            ) : null}
            <Section title="Change identity">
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
            </Section>
            {simulated === false && report.execution === "live" ? (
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
                {actor.data?.capability === "engineer" &&
                (item.state === pending ||
                  [
                    "approved",
                    "rejected",
                    "invalidated",
                    "releasing",
                    "verified",
                    "rolled_back",
                    "release_failed",
                    "recovery_failed",
                  ].includes(item.state)) ? (
                  <ReviewView id={item.id} simulated={item.simulated} />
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
    <div className="records">
      <header className="flex items-center justify-between gap-4">
        <h1>
          {id
            ? (area === "inbox" ? "Ticket" : area.slice(0, -1)) +
              " · " +
              id.slice(0, 8)
            : area}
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
      ) : !id ? (
        <List area={area} />
      ) : area === "inbox" ? (
        <TicketView id={id} />
      ) : (
        <Investigation id={id} review={area === "reviews"} />
      )}
    </div>
  );
}
