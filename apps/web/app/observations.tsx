"use client";
import Image from "next/image";
import { useEffect, useState } from "react";
import { useSession } from "./workspace";
import {
  useData,
  access,
  failure,
  evidence,
  tests,
  assessment,
  ApiError,
  pretty,
  type Evidence,
} from "./client";
import { Section, Output, Code, Status, Loading, Notice, Button } from "./ui";

function Picture({
  run,
  id,
  digest,
}: {
  run: string;
  id: string;
  digest: string;
}) {
  const { token } = useSession();
  const [url, show] = useState("");
  const [error, fail] = useState("");
  const [requested, toggle] = useState(false);
  useEffect(() => {
    if (!requested) return;
    const controller = new AbortController();
    let src = "";
    async function load() {
      try {
        const response = await fetch(
          "/api/investigations/" + run + "/artifacts/" + id,
          {
            headers: access(token),
            signal: controller.signal,
            cache: "no-store",
            redirect: "error",
          },
        );
        if (!response.ok) throw failure(response.status);
        const data = await response.blob();
        if (data.type !== "image/png" || data.size > 500000) throw new Error();
        const hash = await crypto.subtle.digest(
          "SHA-256",
          await data.arrayBuffer(),
        );
        if (
          Array.from(new Uint8Array(hash), (n) =>
            n.toString(16).padStart(2, "0"),
          ).join("") !== digest
        )
          throw new Error();
        if (controller.signal.aborted) return;
        src = URL.createObjectURL(data);
        show(src);
      } catch {
        if (!controller.signal.aborted)
          fail("Screenshot unavailable or integrity check failed.");
      }
    }
    void load();
    return () => {
      controller.abort();
      if (src) URL.revokeObjectURL(src);
    };
  }, [token, requested, run, id, digest]);
  return (
    <div className="my-2">
      <Button
        variant="outline"
        aria-expanded={requested}
        onClick={() => {
          show("");
          fail("");
          toggle(!requested);
        }}
      >
        {requested ? "Close screenshot" : "View screenshot"} ·{" "}
        {digest.slice(0, 8)}
      </Button>
      {error && <p role="alert">{error}</p>}
      {requested && !url && !error && <Loading />}
      {url && (
        <a className="mt-3 block" href={url} target="_blank" rel="noreferrer">
          <Image
            unoptimized
            width={960}
            height={720}
            className="h-auto max-w-full"
            src={url}
            alt={
              "Captured application state " +
              digest.slice(0, 8) +
              " (open full size)"
            }
          />
        </a>
      )}
    </div>
  );
}

type Tool = Evidence["tools"][number];
function payload(output: string) {
  try {
    return JSON.parse(output);
  } catch {
    return output;
  }
}
function content(output: string) {
  const data = payload(output);
  return typeof data === "string" ? data : JSON.stringify(data, null, 2);
}
function Note({ item, position }: { item: Tool; position: number }) {
  return (
    <article id={"evidence-" + position} className="min-w-0 border-b py-4">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <code className="text-xs text-muted">
          #{position} · exit {item.exit_code}
        </code>
        <Status value={item.classification} />
      </div>
      <Output title={item.operation}>{content(item.output)}</Output>
      {item.candidate && (
        <p className="text-xs font-mono text-muted">Source {item.candidate}</p>
      )}
    </article>
  );
}
export function Observations({ id }: { id: string }) {
  const details = useData(
    "investigations/" + id + "/evidence",
    evidence,
    true,
    true,
  );
  if (details.isPending) return <Loading />;
  if (details.isError)
    return (
      <Notice title="Evidence unavailable" retry={() => details.refetch()}>
        {details.error instanceof ApiError && details.error.status === 409
          ? "Waiting for a saved observation."
          : details.error.message}
      </Notice>
    );
  const { tools, artifacts } = details.data;
  return (
    <>
      {tools.length ? (
        tools.map((item, i) => (
          <div key={i}>
            <Note item={item} position={i} />
            {artifacts
              .filter((a) => item.artifacts?.[a.digest] !== undefined)
              .map((a) => (
                <Picture key={a.id} {...a} run={id} />
              ))}
          </div>
        ))
      ) : (
        <Notice title="No tools recorded" />
      )}
      {artifacts
        .filter(
          (a) =>
            !tools.some((item) => item.artifacts?.[a.digest] !== undefined),
        )
        .map((a) => (
          <Picture key={a.id} {...a} run={id} />
        ))}
    </>
  );
}
export function Checks({ id }: { id: string }) {
  const query = useData("investigations/" + id + "/tests", tests, true, true);
  if (query.isPending) return <Loading />;
  if (query.isError)
    return (
      <Notice title="Tests unavailable" retry={() => query.refetch()}>
        {query.error.message}
      </Notice>
    );
  if (!query.data.length) return <Notice title="No tests recorded" />;
  return (
    <>
      {query.data.map(({ position, observation }) => {
        const result = payload(observation.output);
        const label =
          (
            {
              register_regression_test: "Baseline reproducer",
              run_regression_test: "Candidate reproducer",
              run_existing_tests: "Existing suite",
            } as Record<string, string>
          )[observation.operation] ?? pretty(observation.operation);
        return (
          <Section title={label + " · #" + position} key={position}>
            <Status value={observation.classification} />
            <p className="text-muted">Sandbox · exit {observation.exit_code}</p>
            {observation.candidate && <code>{observation.candidate}</code>}
            {typeof result?.passed === "boolean" && (
              <p>
                {result.passed ? "Assertion passed" : "Assertion failed"} ·{" "}
                {result.spec}
              </p>
            )}
            <Code>{content(observation.output)}</Code>
          </Section>
        );
      })}
    </>
  );
}
export function Findings({ id }: { id: string }) {
  const query = useData(
    "investigations/" + id + "/report",
    assessment,
    true,
    true,
  );
  if (query.isPending) return <Loading />;
  if (
    query.isError &&
    query.error instanceof ApiError &&
    query.error.status === 409
  )
    return null;
  if (query.isError)
    return (
      <Notice title="Report unavailable" retry={() => query.refetch()}>
        {query.error instanceof ApiError && query.error.status === 409
          ? "No report has been recorded yet."
          : query.error.message}
      </Notice>
    );
  const data = query.data;
  return (
    <>
      {data.triage && (
        <Section title="Expected and observed">
          <p>Expected · {data.triage.expected}</p>
          <p>Observed · {data.triage.observed}</p>
        </Section>
      )}
      {data.observations?.length ? (
        <Section title="Reproduction">
          {data.observations.map((entry) => (
            <Output
              key={entry.id}
              title={"#" + entry.id + " " + pretty(entry.tool)}
            >
              {content(entry.result ?? "")}
            </Output>
          ))}
        </Section>
      ) : null}
      {data.proposed_causes.length > 0 && (
        <Section title="Proposed cause">
          {data.proposed_causes.map((cause, i) => (
            <div key={i}>
              <p>{cause.cause}</p>
              <code>
                {cause.path} · Evidence #{cause.source}, #{cause.observation}
              </code>
            </div>
          ))}
        </Section>
      )}
      {data.proposed_edits.length > 0 && (
        <Section title="Proposed repair">
          {data.proposed_edits.map((edit, i) => (
            <div key={i}>
              <p>{edit.summary}</p>
              <p className="text-muted">Risk · {edit.risk}</p>
            </div>
          ))}
        </Section>
      )}
      <p className="mt-4 text-xs text-muted">
        {data.provider} · {data.execution}
      </p>
    </>
  );
}
