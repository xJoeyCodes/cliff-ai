"use client";
import Link from "next/link";
import { useState, useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { demoFetch, resetDemo } from "./demo";
export function DemoStrip() {
  const cache = useQueryClient();
  useEffect(() => {
    function sync(e: StorageEvent) {
      if (e.key === "cliff.prototype.v1") void cache.invalidateQueries();
    }
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [cache]);
  return (
    <div className="demoStrip">
      <strong>Interactive demo</strong>
      <span>Examples saved in this browser. Use fictional details.</span>
      <Link href="/mercury">Customer</Link>
      <Link href="/inbox">Engineering</Link>
      <button
        onClick={() => {
          if (
            confirm(
              "Replace demo requests and decisions in this browser with the original examples?",
            )
          ) {
            resetDemo();
            location.assign(
              location.pathname.startsWith("/mercury") ? "/mercury" : "/inbox",
            );
          }
        }}
      >
        Reset demo
      </button>
    </div>
  );
}
export function DemoDecision({
  id,
  stage,
  change,
}: {
  id: string;
  stage: string;
  change: { revision: string; diff: string };
}) {
  const cache = useQueryClient();
  const [choice, choose] = useState(""),
    [comment, edit] = useState(""),
    [error, fail] = useState(false);
  const [editing, open] = useState(false);
  const saved =
    change.diff
      .split("\n")
      .find((l) => l.startsWith("+") && !l.startsWith("+++"))
      ?.slice(1) ?? "";
  const [draft, write] = useState(saved);
  const waiting = stage === "awaiting_engineer_review";
  return (
    <section className="mt-4 grid gap-3">
      {waiting &&
        saved &&
        (editing ? (
          <form
            className="grid gap-3"
            onSubmit={async (e) => {
              e.preventDefault();
              const result = await demoFetch(
                "/api/investigations/" + id + "/demo-draft",
                {
                  method: "POST",
                  body: JSON.stringify({
                    revision: change.revision,
                    line: draft,
                  }),
                },
              );
              if (!result.ok) {
                fail(true);
                return;
              }
              open(false);
              await cache.invalidateQueries();
            }}
          >
            <label>
              Edit proposed line
              <textarea
                className="block w-full rounded border p-3 font-mono"
                spellCheck={false}
                rows={4}
                maxLength={240}
                value={draft}
                onChange={(e) => write(e.target.value)}
              />
            </label>
            <p>
              Saving replaces the example patch. The previous test results will
              no longer apply. Drafts stay in this browser and never execute.
            </p>
            <button
              className="btn primary"
              disabled={
                !draft.trim() || draft === saved || /[\r\n]/.test(draft)
              }
            >
              Save demo revision
            </button>
            <button
              type="button"
              onClick={() => {
                write(saved);
                open(false);
              }}
            >
              Discard edits
            </button>
          </form>
        ) : (
          <button
            className="btn border justify-self-start px-3"
            onClick={() => {
              choose("");
              open(true);
            }}
          >
            Edit proposed code
          </button>
        ))}
      {!editing && (
        <>
          <h3>Demo decision</h3>
          <p>
            These example checks and decisions stay in this browser. No code is
            deployed.
          </p>
          {choice ? (
            <form
              className="grid gap-3"
              onSubmit={async (e) => {
                e.preventDefault();
                const result = await demoFetch(
                  "/api/investigations/" +
                    id +
                    "/" +
                    (choice === "release" ? "releases" : "review"),
                  {
                    method: "POST",
                    body: JSON.stringify({
                      decision: choice,
                      comment,
                      revision: change.revision,
                    }),
                  },
                );
                if (!result.ok) {
                  fail(true);
                  return;
                }
                choose("");
                await cache.invalidateQueries();
              }}
            >
              <label>
                Comment
                <input
                  className="block w-full border p-2"
                  value={comment}
                  onChange={(e) => edit(e.target.value)}
                />
              </label>
              <button className="btn primary">
                Confirm simulated {choice}
              </button>
              <button type="button" onClick={() => choose("")}>
                Cancel
              </button>
            </form>
          ) : (
            <div className="flex gap-3">
              {(waiting
                ? ["approve", "reject"]
                : stage === "approved"
                  ? ["release"]
                  : []
              ).map((a) => (
                <button
                  key={a}
                  className="btn border p-2"
                  onClick={() => choose(a)}
                >
                  Simulate{" "}
                  {a === "approve"
                    ? "approval"
                    : a === "reject"
                      ? "rejection"
                      : "release"}
                </button>
              ))}
            </div>
          )}
        </>
      )}
      {error && (
        <p role="alert">This example changed. Refresh to review it again.</p>
      )}
    </section>
  );
}
