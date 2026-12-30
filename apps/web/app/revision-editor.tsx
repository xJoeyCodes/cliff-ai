"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { z } from "zod";
import { useData, useCommand, receipt, type Binding } from "./client";

const file = z.object({
  source: z.string(),
  position: z.number().int().nonnegative(),
});

export function RevisionEditor({
  id,
  binding,
  editable,
  setEditing,
}: {
  id: string;
  binding: Binding;
  editable: boolean;
  setEditing: (editing: boolean) => void;
}) {
  const path = "investigations/" + id;
  const router = useRouter();
  const [visible, show] = useState(false);
  const [draft, write] = useState<string | null>(null);
  const [confirm, ask] = useState(false);
  const workspace = useData(path + "/workspace", file, visible);
  const submit = useCommand(path + "/revisions", receipt, ({ id: next }) =>
    router.push("/investigations/" + next),
  );
  const lines = workspace.data?.source.split("\n") ?? [];
  const index = workspace.data?.position ?? 0;
  const original = lines[index] ?? "";
  const line = draft ?? original;
  const busy = submit.isPending || submit.isSuccess;
  return (
    <div className="grid min-w-0 gap-3 text-sm">
      <button
        className="justify-self-start text-accent font-medium"
        aria-expanded={visible}
        onClick={() => {
          setEditing(!visible && editable);
          show(!visible);
          ask(false);
          write(null);
        }}
      >
        {visible ? "Close workspace" : "Open sandbox code"}
      </button>
      {visible &&
        (workspace.isPending ? (
          <p role="status">Opening the candidate...</p>
        ) : workspace.error ? (
          <p role="alert">{workspace.error.message}</p>
        ) : (
          <>
            <div className="flex flex-wrap justify-between gap-2">
              <code>shop.py</code>
              <span className="text-muted">
                Mercury / Candidate {binding.revision.slice(0, 10)}
              </span>
            </div>
            <div
              tabIndex={0}
              role="region"
              aria-label="Candidate source"
              className="relative max-h-72 overflow-auto rounded-lg border border-border"
            >
              <pre className="w-max min-w-full py-2 font-mono text-[13px] leading-6">
                {lines.map((content, i) => (
                  <span
                    key={i}
                    ref={(el) => {
                      if (
                        el &&
                        i === index &&
                        el.parentElement?.parentElement
                      ) {
                        const scroller = el.parentElement.parentElement;
                        if (scroller.dataset.positioned) return;
                        scroller.scrollTop =
                          el.offsetTop - scroller.offsetTop - 90;
                        scroller.dataset.positioned = "yes";
                      }
                    }}
                    className={
                      "block pr-4 " +
                      (i === index ? "bg-accent/10 text-accent" : "")
                    }
                  >
                    <span className="inline-block w-14 select-none pr-4 text-right text-muted">
                      {i + 1}
                    </span>
                    {i === index ? line : content}
                  </span>
                ))}
              </pre>
            </div>
            {editable && (
              <>
                <div className="editComparison">
                  <p role="status">
                    {line === original
                      ? "Saved candidate"
                      : "Unsaved draft / checks apply to saved code"}{" "}
                    &middot; {binding.revision.slice(0, 10)}
                  </p>
                  <div>
                    <span>Saved line</span>
                    <pre>{original}</pre>
                  </div>
                  <label className="grid gap-2">
                    Edit line {index + 1}
                    <textarea
                      className="w-full rounded-lg border border-border bg-transparent p-3 font-mono text-[13px]"
                      rows={2}
                      maxLength={240}
                      spellCheck={false}
                      value={line}
                      disabled={busy}
                      onChange={(e) => {
                        write(e.target.value);
                        ask(false);
                        submit.reset();
                      }}
                    />
                  </label>
                </div>
                <p className="text-muted">
                  Keep indentation. Only this line is editable in the current
                  Mercury scope. Cliff checks the original failing case, your
                  revision and the existing tests in a fresh sandbox.
                </p>
                {confirm && (
                  <p role="status">
                    This replaces the current review with a new run. The old
                    diff and results stay in history. Passing changes require a
                    new approval.
                  </p>
                )}
                {submit.error && (
                  <p role="alert">
                    {submit.error.message} Check the permitted line and refresh
                    if the review changed.
                  </p>
                )}
                <div className="flex gap-2 flex-wrap">
                  <button
                    className="btn primary"
                    type="button"
                    disabled={busy || !line.trim() || /[\r\n]/.test(line)}
                    onClick={() => {
                      if (!confirm) {
                        ask(true);
                        return;
                      }
                      submit.mutate({
                        baseline: binding.baseline,
                        revision: binding.revision,
                        proof: binding.proof,
                        digest: binding.digest,
                        line,
                      });
                    }}
                  >
                    {busy
                      ? "Opening new run..."
                      : confirm
                        ? "Confirm new run"
                        : line === original
                          ? "Recheck in sandbox"
                          : "Test revision"}
                  </button>
                  <button
                    className="btn"
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      ask(false);
                      write(null);
                      submit.reset();
                    }}
                  >
                    Discard edits
                  </button>
                </div>
              </>
            )}
          </>
        ))}
    </div>
  );
}
