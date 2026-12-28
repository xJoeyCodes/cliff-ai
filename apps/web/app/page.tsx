"use client";
import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowUp,
  ListPlus,
  LockKeyhole,
  LoaderCircle,
  Undo2,
} from "lucide-react";
import { Button } from "./ui";
import { useSession } from "./workspace";
import { Ridge } from "./ridge";
import "./intake.css";

const guide =
  "Steps to reproduce:\n1. \n\nExpected result:\n\nActual result:\n";
export default function Intake() {
  const [description, update] = useState("");
  const [error, setError] = useState("");
  const field = useRef<HTMLTextAreaElement>(null);
  const { token, notify } = useSession();
  const cache = useQueryClient();
  const submit = useMutation({
    mutationFn: async (description: string) => {
      const response = await fetch("/api/tickets", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: "Bearer " + token } : {}),
        },
        body: JSON.stringify({ description }),
      });
      if (!response.ok)
        throw new Error(
          response.status === 401
            ? "Check your access token or sign out to submit."
            : "Could not save ticket. Check the API and try again.",
        );
      const result = await response.json();
      if (!result.id)
        throw new Error("Missing receipt. Check the inbox before retrying.");
      return result.id as string;
    },
    onSuccess: (id) => {
      update("");
      notify("Ticket saved · " + id);
      cache.invalidateQueries({
        predicate: (q) => String(q.queryKey[0]).startsWith("tickets"),
      });
    },
    onError: (failure) => setError(failure.message),
  });
  function template() {
    update(description === guide ? "" : guide);
    setError("");
    requestAnimationFrame(() => {
      field.current?.focus();
      field.current?.setSelectionRange(
        guide.indexOf("1. ") + 3,
        guide.indexOf("1. ") + 3,
      );
    });
  }
  return (
    <div className="intake">
      <div className="intakeInner">
        <Ridge />
        <h1>What went wrong?</h1>
        <p className="intro">Create a support ticket for the Mercury team.</p>
        {submit.isSuccess && !description && (
          <p className="receipt">
            Last receipt <code>{submit.data}</code>
          </p>
        )}
        <form
          className="editor"
          onSubmit={(event) => {
            event.preventDefault();
            const value = description.trim();
            if (!value || value === guide.trim()) {
              setError("Add a description of the issue.");
              field.current?.focus();
              return;
            }
            if (!submit.isPending) {
              setError("");
              submit.mutate(value);
            }
          }}
        >
          <textarea
            aria-label="What went wrong?"
            ref={field}
            id="description"
            name="description"
            value={description}
            onChange={(e) => {
              update(e.target.value);
              setError("");
            }}
            maxLength={8000}
            disabled={submit.isPending}
            placeholder="Describe the issue, what you expected, and what happened instead…"
            aria-invalid={!!error}
            aria-describedby={error ? "privacy intake-error" : "privacy"}
          />
          <div className="actions">
            {!description || description === guide ? (
              <Button
                type="button"
                disabled={submit.isPending}
                onClick={template}
              >
                {description ? <Undo2 /> : <ListPlus />}
                {description ? "Remove template" : "Use template"}
              </Button>
            ) : (
              <span className="pl-2 font-mono text-xs text-muted">
                {description.length} / 8000
              </span>
            )}
            <Button type="submit" variant="primary" disabled={submit.isPending}>
              {submit.isPending ? (
                <>
                  <LoaderCircle className="motion-safe:animate-spin" />
                  Saving…
                </>
              ) : (
                <>
                  Submit ticket
                  <ArrowUp />
                </>
              )}
            </Button>
          </div>
        </form>
        {error && (
          <p
            role="alert"
            id="intake-error"
            className="mt-3 text-[var(--failure)]"
          >
            {error}
          </p>
        )}
        <div id="privacy" className="privacy">
          <LockKeyhole />
          <span>
            Demo workspace · Keep credentials and personal data out of tickets.
          </span>
        </div>
      </div>
    </div>
  );
}
