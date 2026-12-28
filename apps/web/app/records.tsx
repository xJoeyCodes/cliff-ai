"use client";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import {
  useQuery,
  useQueryClient,
  useQueries,
  type UseQueryResult,
} from "@tanstack/react-query";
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

type Ticket = {
  id: string;
  description: string;
  created: string;
  author: string;
  investigations: Run[];
};
type Run = {
  id: string;
  state: string;
  created: string;
  scope: string;
  ticket: string;
  reason?: string;
  stage?: string;
  simulated?: boolean;
};
type Release = {
  id: string;
  state: string;
  created: string;
  run: string;
  candidate: string;
};
type Evidence = {
  tools: {
    operation: string;
    output: string;
    classification: string;
    exit_code: number;
  }[];
};
type Review = {
  stage: string;
  verified: boolean;
  report: {
    proposed_causes: { cause: string; path: string }[];
    proposed_edits: { summary: string; risk: string }[];
  };
  change: {
    baseline: string;
    revision: string;
    digest: string;
    proof: string;
    diff: string;
  };
};
async function request<T>(
  path: string,
  token: string,
  signal: AbortSignal,
): Promise<T> {
  const r = await fetch("/api/" + path, {
    signal,
    cache: "no-store",
    headers: { Authorization: "Bearer " + token },
  });
  if (!r.ok)
    throw new Error(
      r.status === 401
        ? "Sign out and enter a valid operator token."
        : r.status === 403
          ? "Engineer access required."
          : r.status === 409
            ? "This investigation has no matching evidence yet."
            : r.status === 404
              ? "This record could not be found."
              : "The API is unavailable. Check your connection.",
    );
  return r.json();
}
function useRecord<T>(path: string, watch = false): UseQueryResult<T, Error> {
  const { token } = useSession();
  return useQuery<T>({
    queryKey: [path],
    enabled: !!token,
    refetchInterval: watch ? 8000 : false,
    queryFn: ({ signal }) => request<T>(path, token, signal),
  });
}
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
  const [offset, setOffset] = useState(0);
  const query = useRecord<Ticket[]>("tickets?offset=" + offset);
  return (
    <Result query={query}>
      {(data) => (
        <Queue
          key={offset}
          data={data}
          area={area}
          offset={offset}
          move={setOffset}
        />
      )}
    </Result>
  );
}

function Queue({
  data,
  area,
  offset,
  move,
}: {
  data: Ticket[];
  area: string;
  offset: number;
  move: (n: number) => void;
}) {
  const [term, setTerm] = useState("");
  const { token } = useSession();
  const size = area === "inbox" ? 100 : 10;
  const page = data.slice(0, size);
  const details = useQueries({
    queries:
      area === "inbox"
        ? []
        : page.map((item) => {
            const path = "tickets/" + item.id;
            return {
              queryKey: [path],
              queryFn: ({ signal }: { signal: AbortSignal }) =>
                request<Ticket>(path, token, signal),
            };
          }),
  });
  const failed = details.find((q) => q.isError);
  const search = term.trim().toLowerCase();
  const rows = page
    .flatMap<{
      label: string;
      path: string;
      state: string;
      created: string;
      id: string;
    }>((ticket, i) => {
      if (area === "inbox")
        return [
          {
            ...ticket,
            label: ticket.description,
            path: "/inbox/" + ticket.id,
            state: "received",
          },
        ];
      return (details[i].data?.investigations ?? [])
        .filter((r) =>
          area === "reviews"
            ? r.state === "awaiting_engineer_review"
            : !!r.scope,
        )
        .map((run) => ({
          ...run,
          label: ticket.description,
          path: "/" + area + "/" + run.id,
        }));
    })
    .filter((row) => (row.label + " " + row.id).toLowerCase().includes(search));
  return (
    <>
      <label className="my-6 flex max-w-sm items-center gap-2 rounded-control border bg-surface px-3 text-muted">
        <Search />
        <input
          type="search"
          aria-label="Filter current page"
          className="border-0! py-2! text-ink"
          placeholder="Filter this page by description or ID"
          value={term}
          onChange={(e) => setTerm(e.target.value)}
        />
      </label>
      {failed ? (
        <Notice title="Unable to load" retry={() => failed.refetch()}>
          {failed.error?.message}
        </Notice>
      ) : details.some((q) => q.isPending) ? (
        <Loading />
      ) : rows.length ? (
        <div className="divide-y border-y">
          {rows.map((item) => (
            <Row key={item.id} {...item} />
          ))}
        </div>
      ) : (
        <Notice title={search ? "No matches" : "No " + area + " on this page"}>
          {!data.length ? (
            <Link href="/" className="text-accent hover:underline">
              New ticket
            </Link>
          ) : search ? (
            "Try another description or ID."
          ) : area === "reviews" ? (
            "Candidates appear here when ready for review."
          ) : (
            "An engineer can start an investigation from the operator API."
          )}
        </Notice>
      )}
      <div className="mt-6 flex justify-between">
        {offset > 0 && (
          <Button onClick={() => move(offset - size)}>Previous</Button>
        )}
        {data.length >= size && (
          <Button onClick={() => move(offset + size)}>Next</Button>
        )}
      </div>
    </>
  );
}
function TicketView({ id }: { id: string }) {
  const ticket = useRecord<Ticket>("tickets/" + id, true);
  return (
    <Result query={ticket}>
      {(item) => (
        <>
          <Section title="Customer report">
            <p className="whitespace-pre-wrap text-[15px]">
              {item.description}
            </p>
          </Section>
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
  const review = useRecord<Review>("investigations/" + id + "/review");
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
  const evidence = useRecord<Evidence>(
    "investigations/" + id + "/evidence",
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
  const results = useRecord<
    { position: number; observation: Evidence["tools"][number] }[]
  >("investigations/" + id + "/tests");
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
  const source = useRecord<Ticket>("tickets/" + item.ticket);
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
  const run = useRecord<Run>("investigations/" + id, true);
  return (
    <Result query={run}>
      {(item) => <Report item={item} review={review} />}
    </Result>
  );
}
function Releases({ id }: { id?: string }) {
  const releases = useRecord<Release[]>("releases", true);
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
