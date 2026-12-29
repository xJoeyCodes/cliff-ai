"use client";
import { CliffCore } from "./core";
import Link from "next/link";
import { useState } from "react";
import { z } from "zod";
import { Button, Status, Section, Notice, Loading, Code } from "./ui";
import {
  release,
  useData,
  target,
  explain,
  pretty,
  type Release,
} from "./client";
import { useFeed } from "./feed";

function Progress({ entry }: { entry: Release }) {
  const { connection, entries, reconnect } = useFeed("releases/" + entry.id);
  return (
    <Section title="Deployment activity">
      <div className="flex flex-wrap justify-between">
        <div className="releaseEntry flex items-center gap-3" role="status">
          <CliffCore state={entry.state} />
          <Status value={entry.state} />
        </div>
        <span role="status" className="text-muted">
          {connection}
        </span>
      </div>
      {connection.includes("interrupt") && (
        <Button onClick={reconnect}>Reconnect</Button>
      )}
      {entries.map((row) => (
        <p
          key={row.id}
          className={
            row === entries.at(-1) && connection === "Connected"
              ? "arrival"
              : undefined
          }
        >
          <time className="mr-4 font-mono text-xs text-muted">
            {new Date(row.created).toLocaleTimeString()}
          </time>
          {pretty(row.kind)} · {pretty(row.state)}
        </p>
      ))}
    </Section>
  );
}

function Mark({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid min-w-0 gap-2">
      <span className="text-muted">{label}</span>
      <code>{value}</code>
    </div>
  );
}
function Results({ entry }: { entry: Release }) {
  let detail = entry.detail;
  try {
    detail = JSON.stringify(JSON.parse(detail), null, 2);
  } catch {}
  return (
    <>
      <Progress entry={entry} />
      <Section title="Mercury application checks">
        <p>
          {entry.state === "verified"
            ? "The controller verified the activated revision against the approved reproducer."
            : explain(entry.state)}
        </p>
        <Code>{detail}</Code>
      </Section>
      <Section title="Release identity">
        <Mark label="Previous version" value={entry.previous} />
        <Mark label="Approved candidate" value={entry.candidate} />
        <p>
          Requested by {entry.actor} ·{" "}
          {new Date(entry.created).toLocaleString()}
        </p>
        <Link href={"/reviews/" + entry.run} className="text-accent">
          Inspect approved repair and sandbox tests
        </Link>
      </Section>
      <Link href="/releases" className="mt-5 block text-accent">
        All release records
      </Link>
    </>
  );
}

export function History({ id }: { id?: string }) {
  const list = useData("releases", z.array(release), !id, true);
  const run = useData("releases/" + id, release, !!id, true);
  const live = useData("mercury", target, true, true);
  const [state, filter] = useState("");
  const selected = id ? run : list;
  const records = list.data?.filter((r) => !state || r.state === state);
  return (
    <>
      <Section title="Local Mercury">
        {live.isError ? (
          <Notice
            title="Application revision unavailable"
            retry={() => live.refetch()}
          >
            {live.error.message}
          </Notice>
        ) : live.isPending ? (
          <Loading />
        ) : (
          <>
            <p>
              {live.data.ready
                ? "Active application"
                : "Mercury is offline or waiting for initialization."}
            </p>
            {live.data.revision && (
              <Mark label="Current source SHA-256" value={live.data.revision} />
            )}
            {live.data.run && (
              <Link className="text-accent" href={"/reviews/" + live.data.run}>
                Current candidate
              </Link>
            )}
          </>
        )}
      </Section>
      {selected.isError ? (
        <Notice title="Cannot load release" retry={() => selected.refetch()}>
          {selected.error.message}
        </Notice>
      ) : id ? (
        run.data ? (
          <Results entry={run.data} />
        ) : (
          <Loading />
        )
      ) : !records ? (
        <Loading />
      ) : (
        <Section title="Release history">
          <select
            className="justify-self-start"
            aria-label="Filter releases"
            value={state}
            onChange={(e) => filter(e.target.value)}
          >
            <option value="">All statuses</option>
            {Array.from(new Set(list.data?.map((r) => r.state))).map(
              (choice) => (
                <option key={choice} value={choice}>
                  {pretty(choice)}
                </option>
              ),
            )}
          </select>
          {records.length ? (
            records.map((item) => (
              <Link
                key={item.id}
                className="record"
                href={"/releases/" + item.id}
              >
                <div className="min-w-0">
                  Mercury · <code>{item.candidate.slice(0, 10)}</code>
                  <p className="text-muted text-xs">
                    {new Date(item.created).toLocaleString()} · {item.actor}
                  </p>
                </div>
                <Status value={item.state} />
              </Link>
            ))
          ) : (
            <Notice
              title={state ? "No matching releases" : "No releases recorded"}
            />
          )}
        </Section>
      )}
    </>
  );
}
