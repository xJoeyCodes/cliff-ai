"use client";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { ChevronRight, RefreshCw, Search } from "lucide-react";
import { Account, ThemeButton, useSession } from "./workspace";
import {
  Button,
  Notice,
  Loading,
  ReviewControls,
  Section,
  Code,
  Status,
  Sections,
  Output,
} from "./ui";
import "./records.css";

import {
  useData as useRecord,
  ticket as ticketSchema,
  run as runSchema,
  review as reviewSchema,
  evidence as evidenceSchema,
  tests as testsSchema,
  release as releaseSchema,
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
                  area === "reviews" ? r.state === pending : !!r.scope,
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
                        ? "No changes awaiting review"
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
                label={run.scope || "Pending triage"}
                path={"/investigations/" + run.id}
              />
            ))}
          </Section>
        </>
      )}
    </Result>
  );
}
function ReviewView({ id }: { id: string }) {
  const review = useRecord("investigations/" + id + "/review", reviewSchema);
  const [expanded, expand] = useState(false);
  return (
    <Result query={review}>
      {({ report, change, verified }) => (
        <div className="min-w-0">
          <Section title="Proposed cause">
            {report.proposed_causes.map((finding, i) => (
              <p key={i}>
                {finding.cause}{" "}
                <code className="inline-block rounded bg-surface px-1.5 font-mono text-[13px]">
                  {finding.path}
                </code>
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
                onInspect={() => expand(!expanded)}
              />
            </div>
            {expanded && <Code>{change.diff}</Code>}
          </Section>
          <Section title="Change identity">
            <p>{verified ? "Evidence verified" : "Review checks incomplete"}</p>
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
            <p className="text-muted">
              Engineer decisions are available in the operator API.
            </p>
          </Section>
        </div>
      )}
    </Result>
  );
}
function Observations({ id }: { id: string }) {
  const evidence = useRecord(
    "investigations/" + id + "/evidence",
    evidenceSchema,
    true,
    true,
  );
  return (
    <Result query={evidence}>
      {(data) =>
        data.tools.length ? (
          data.tools.map((event, i) => (
            <div className="border-b py-2" key={i}>
              <Status value={event.classification} />
              <Output title={event.operation}>{event.output}</Output>
            </div>
          ))
        ) : (
          <Notice title="No tools recorded" />
        )
      }
    </Result>
  );
}
function Checks({ id }: { id: string }) {
  const results = useRecord("investigations/" + id + "/tests", testsSchema);
  return (
    <Result query={results}>
      {(rows) =>
        rows.length ? (
          rows.map(({ position, observation }) => (
            <Section
              title={observation.operation.replaceAll("_", " ")}
              key={position}
            >
              <Status value={observation.classification} />
              <Code>{observation.output}</Code>
            </Section>
          ))
        ) : (
          <Notice title="No tests recorded" />
        )
      }
    </Result>
  );
}

function Report({ item, review }: { item: Run; review: boolean }) {
  const source = useRecord("tickets/" + item.ticket, ticketSchema);
  return (
    <div className="caseLayout">
      <div className="min-w-0">
        <div className="mb-6 flex flex-wrap items-center gap-3">
          <Status value={item.state} />
          {item.simulated && (
            <span className="text-[13px] font-medium text-[var(--warning)]">
              Simulated execution
            </span>
          )}
        </div>
        <div className="mb-6 grid gap-3">
          <p className="text-muted">{explain(item.state, item.reason)}</p>
          <Cancel item={item} />
        </div>
        {item.scope && !review && <Timeline key={item.id} item={item} />}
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
                {item.stage && item.stage !== item.state && !review && (
                  <Section title="Last recorded stage">
                    {item.stage.replaceAll("_", " ")}
                  </Section>
                )}
                {item.reason && (
                  <Section title="Reason">
                    {item.reason.replaceAll("_", " ")}
                  </Section>
                )}
                {(review || item.state === "awaiting_engineer_review") && (
                  <ReviewView id={item.id} />
                )}
              </>
            ),
            Evidence: <Observations id={item.id} />,
            Tests: <Checks id={item.id} />,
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
function Releases({ id }: { id?: string }) {
  const releases = useRecord("releases", z.array(releaseSchema), true, true);
  return (
    <Result query={releases}>
      {(list) => {
        const rows = list.filter((item) => !id || item.id === id);
        if (!rows.length)
          return (
            <Notice
              title={id ? "Release unavailable" : "No releases recorded"}
            />
          );
        return rows.map((item) =>
          id ? (
            <Section title="Release record" key={item.id}>
              <Status value={item.state} />
              <Code>{JSON.stringify(item, null, 2)}</Code>
              <Link
                href={"/investigations/" + item.run}
                className="text-accent hover:underline"
              >
                View investigation
              </Link>
            </Section>
          ) : (
            <Row
              key={item.id}
              path={"/releases/" + item.id}
              {...item}
              label={"Mercury · " + item.candidate.slice(0, 10)}
            />
          ),
        );
      }}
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
        <Releases id={id} />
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
