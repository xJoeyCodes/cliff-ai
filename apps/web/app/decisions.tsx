"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button, Modal, Section, Notice } from "./ui";
import { useSession } from "./workspace";
import {
  useActor,
  useData,
  target,
  receipt,
  decision,
  review,
  pending,
  fetchRecord,
  type Review,
  type Binding,
} from "./client";

type Action = "approve" | "reject" | "release";
const labels = {
  approve: "Approve repair",
  reject: "Reject repair",
  release: "Release to Mercury",
};
function exact({
  baseline,
  digest,
  revision,
  proof,
}: Review["change"]): Binding {
  return { baseline, digest, revision, proof };
}
function matches(left: Binding, right: Binding) {
  return (
    left.baseline === right.baseline &&
    left.revision === right.revision &&
    left.digest === right.digest &&
    left.proof === right.proof
  );
}
function canAct(live: Review, verb: Action) {
  if (
    live.report.execution !== "live" ||
    live.report.baseline !== live.change.baseline ||
    live.report.candidate !== live.change.revision
  )
    return false;

  if (verb === "release")
    return !!(
      live.verified &&
      live.stage === "approved" &&
      live.change.status === "approved" &&
      live.decision?.decision === "approve" &&
      matches(live.decision.binding, live.change)
    );
  return (
    !live.decision &&
    live.stage === pending &&
    live.change.status === "pending" &&
    (verb === "reject" || live.verified)
  );
}

function Confirmation({
  action,
  id,
  value,
}: {
  action: Action;
  id: string;
  value: Review;
}) {
  const actor = useActor();
  const { token, notify } = useSession();
  const cache = useQueryClient();
  const router = useRouter();
  const [locked, freeze] = useState<Binding | null>(null);
  const [comment, setComment] = useState("");
  const [ack, setAck] = useState(false);
  const release = action === "release";
  const base = "investigations/" + id;
  const stale =
    !!locked && (!matches(locked, value.change) || !canAct(value, action));
  const submit = useMutation({
    retry: false,
    mutationFn: async (bound: Binding) => {
      const latest = await fetchRecord(base + "/review", review, token);
      if (
        !canAct(latest, action) ||
        !matches(bound, latest.change) ||
        value.change.diff !== latest.change.diff
      )
        throw new Error(
          "The reviewed candidate changed. Close this dialog and refresh.",
        );
      if (release) {
        const slot = await fetchRecord("mercury", target, token);
        if (
          !slot.ready ||
          slot.busy ||
          (slot.revision && slot.revision !== slot.baseline)
        )
          throw new Error(
            "Mercury changed or is busy. Refresh the release record.",
          );
        const accepted = await fetchRecord(
          base + "/releases",
          receipt,
          token,
          undefined,
          bound,
        );
        return "/releases/" + accepted.id;
      }
      const record = await fetchRecord(
        base + "/review",
        decision,
        token,
        undefined,
        { ...bound, decision: action, comment: comment.trim() },
      );
      if (record.decision !== action || !matches(bound, record.binding))
        throw new Error("Refresh to inspect the decision on record.");
      return "";
    },
    onSuccess: (next) => {
      freeze(null);
      notify(next ? "Release request accepted" : "Decision recorded");
      if (next) router.push(next);
    },
    onSettled: () => {
      void cache.invalidateQueries();
    },
  });
  if (actor.isError || actor.data?.capability !== "engineer") return null;
  return (
    <Modal
      title={labels[action]}
      open={!!locked}
      onOpenChange={(open) => {
        if (submit.isPending) return;
        freeze(open ? exact(value.change) : null);
        setAck(false);
        setComment("");
        submit.reset();
      }}
      trigger={
        <Button
          variant={action === "reject" ? "outline" : "primary"}
          disabled={submit.isSuccess}
        >
          {labels[action]}
        </Button>
      }
    >
      {locked && (
        <form
          className="confirmChange"
          onSubmit={(e) => {
            e.preventDefault();
            if (
              !submit.isPending &&
              !submit.isSuccess &&
              !submit.error &&
              ack &&
              !stale
            )
              submit.mutate(locked);
          }}
        >
          <p>
            {release
              ? "Replace the live local Mercury revision, reset demo shopping state and run health and regression checks?"
              : action === "approve"
                ? "Record approval for this exact diff and test evidence. Mercury stays on its current version."
                : "Reject this proposal and close the review for this attempt?"}
          </p>
          <div className="exactChange">
            <strong>
              {release ? "Release" : "Decision"} on revision{" "}
              <code>{locked.revision.slice(0, 12)}</code>
            </strong>
            <p>
              Patch <code>{locked.digest.slice(0, 12)}</code> &middot; Evidence{" "}
              <code>{locked.proof.slice(0, 12)}</code>
            </p>
          </div>
          <dl>
            {Object.entries(locked).map(([name, value]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>
                  <code>{value}</code>
                </dd>
              </div>
            ))}
          </dl>
          {!release && (
            <label>
              Decision comment (optional)
              <textarea
                value={comment}
                maxLength={500}
                disabled={submit.isPending}
                onChange={(e) => setComment(e.target.value)}
              />
            </label>
          )}
          <label className="flex gap-3">
            <input
              className="size-4! mt-1 shrink-0"
              type="checkbox"
              required
              checked={ack}
              onChange={(e) => setAck(e.target.checked)}
            />
            {release
              ? "I authorize this controlled local release."
              : "I inspected this candidate and its evidence."}
          </label>
          {(submit.error || stale) && (
            <p role="alert">
              {submit.error?.message ?? "Stale candidate. Refresh the review."}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              disabled={submit.isPending}
              onClick={() => freeze(null)}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={
                !ack ||
                stale ||
                !!submit.error ||
                submit.isSuccess ||
                submit.isPending
              }
            >
              {submit.isPending
                ? "Checking…"
                : {
                    approve: "Confirm approval",
                    reject: "Confirm rejection",
                    release: "Confirm release",
                  }[action]}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
export function Decisions({
  id,
  value,
  inspected,
}: {
  id: string;
  value: Review;
  inspected: string;
}) {
  const actor = useActor();
  const slot = useData("mercury", target, value.stage === "approved", true);
  const decision = value.decision;
  const canRelease = canAct(value, "release");
  const open = canAct(value, "reject");
  if (actor.isError || actor.data?.capability !== "engineer") return null;
  return (
    <Section title="Engineer decision">
      {decision && (
        <>
          <p>
            {decision.actor} · {decision.decision} ·{" "}
            <time dateTime={decision.created}>
              {new Date(decision.created).toLocaleString()}
            </time>
          </p>
          {decision.comment && (
            <p className="whitespace-pre-wrap">{decision.comment}</p>
          )}
        </>
      )}
      {open && (
        <div className="grid gap-3">
          {!value.verified ? (
            <p role="alert">
              Verification is incomplete or stale. Approval is blocked.
            </p>
          ) : inspected !== value.change.proof ? (
            <p>Inspect the exact diff and test evidence before deciding.</p>
          ) : null}
          <div className="flex flex-wrap gap-3">
            {canAct(value, "approve") && inspected === value.change.proof && (
              <Confirmation
                key={value.change.proof}
                value={value}
                id={id}
                action="approve"
              />
            )}
            <Confirmation value={value} id={id} action="reject" />
          </div>
        </div>
      )}
      {value.stage === "approved" && (
        <>
          {!canRelease ? (
            <p role="alert">
              The approval is stale or cannot be verified. Refresh the record.
            </p>
          ) : slot.isError ? (
            <Notice title="Cannot check Mercury" retry={() => slot.refetch()}>
              {slot.error.message}
            </Notice>
          ) : !slot.data ? (
            <p>Checking live revision…</p>
          ) : !slot.data.ready ? (
            <p role="alert">
              Mercury is offline. Start the local demo before releasing.
            </p>
          ) : slot.data.busy ? (
            <p>Another release or recovery is active.</p>
          ) : slot.data.revision &&
            slot.data.baseline !== slot.data.revision ? (
            <p role="alert">The approved baseline is stale.</p>
          ) : (
            <div className="grid justify-items-start gap-4">
              <p>Approved. Mercury requires a separate release request.</p>
              <Confirmation id={id} value={value} action="release" />
            </div>
          )}
        </>
      )}
      {!open && !decision && value.stage === pending && (
        <p role="alert">
          Review identity mismatch. Refresh the record before making a decision.
        </p>
      )}
      {!open && value.stage !== "approved" && (
        <Link className="text-accent" href="/releases">
          Open release history
        </Link>
      )}
    </Section>
  );
}
