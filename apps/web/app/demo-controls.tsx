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
export function DemoDecision({ id, stage }: { id: string; stage: string }) {
  const cache = useQueryClient();
  const [choice, choose] = useState(""),
    [comment, edit] = useState(""),
    [error, fail] = useState(false);
  const waiting = stage === "awaiting_engineer_review";
  return (
    <section className="mt-4 grid gap-3">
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
                body: JSON.stringify({ decision: choice, comment }),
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
          <button className="btn primary">Confirm simulated {choice}</button>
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
      {error && (
        <p role="alert">This example changed. Refresh to review it again.</p>
      )}
    </section>
  );
}
