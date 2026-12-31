"use client";
import { demo } from "./demo";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Section, Notice } from "./ui";
import {
  useActor,
  useCommand,
  receipt,
  active,
  pending,
  type Ticket,
  type Run,
} from "./client";

export function Begin({ ticket }: { ticket: Ticket }) {
  const actor = useActor();
  const router = useRouter();
  const [scope, choose] = useState("");
  const [confirm, set] = useState(false);
  const start = useCommand(
    "tickets/" + ticket.id + "/investigations",
    receipt,
    ({ id }) => router.push("/investigations/" + id),
  );
  const current = ticket.investigations.find(
    (r) =>
      active.has(r.state) ||
      [pending, "approved", "releasing"].includes(r.state),
  );
  return (
    <Section title="Investigation scope">
      {current ? (
        <Link className="text-accent" href={"/investigations/" + current.id}>
          Open current work
        </Link>
      ) : actor.isError ? (
        <Notice title="Access unavailable" retry={() => actor.refetch()}>
          {actor.error.message}
        </Notice>
      ) : actor.data?.capability !== "engineer" ? (
        <p>
          {actor.isPending
            ? "Checking access…"
            : "An engineer can start an investigation."}
        </p>
      ) : (
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (
              !scope ||
              !actor.data?.scopes.includes(scope) ||
              start.isPending
            )
              return;
            if (!confirm) {
              set(true);
              return;
            }
            start.mutate({ scope });
          }}
        >
          <label className="grid gap-2">
            Mercury scope
            <select
              required
              disabled={start.isPending}
              value={scope}
              onChange={(e) => {
                choose(e.target.value);
                set(false);
                start.reset();
              }}
            >
              <option value="">Choose affected feature</option>
              {actor.data.scopes.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          {confirm && (
            <p>
              {demo
                ? "Explore an example investigation for this ticket?"
                : "Investigate " + scope + " in a new sandbox?"}{" "}
              {!demo && "This can use paid model calls."}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              disabled={!scope || start.isPending || start.isSuccess}
            >
              {start.isPending
                ? "Starting…"
                : confirm
                  ? "Confirm investigation"
                  : "Start investigation"}
            </Button>
            {confirm && (
              <Button
                type="button"
                disabled={start.isPending}
                onClick={() => set(false)}
              >
                Back
              </Button>
            )}
          </div>
          {start.error && <p role="alert">{start.error.message}</p>}
        </form>
      )}
    </Section>
  );
}
export function Cancel({ item }: { item: Run }) {
  const actor = useActor();
  const [confirm, set] = useState(false);
  const stop = useCommand(
    "investigations/" + item.id + "/cancel",
    receipt,
    () => set(false),
  );

  if (
    actor.data?.capability !== "engineer" ||
    !["queued", "running"].includes(item.state)
  )
    return null;
  return (
    <div className="grid gap-2 justify-items-start">
      {confirm ? (
        <>
          <p>Stop the sandbox? Collected evidence will be retained.</p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={stop.isPending || stop.isSuccess}
              onClick={() => stop.mutate({})}
            >
              Confirm cancellation
            </Button>
            <Button onClick={() => set(false)}>Keep running</Button>
          </div>
        </>
      ) : (
        <Button
          variant="outline"
          disabled={stop.isSuccess}
          onClick={() => set(true)}
        >
          Cancel investigation
        </Button>
      )}
      {stop.error && <p role="alert">{stop.error.message}</p>}
    </div>
  );
}
