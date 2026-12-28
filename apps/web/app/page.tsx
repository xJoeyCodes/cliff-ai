"use client";

import { useState, type FormEvent } from "react";

export default function Workspace() {
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const description = String(new FormData(form).get("description")).trim();
    if (!description) {
      setStatus("Enter a description.");
      return;
    }
    if (busy) return;
    setBusy(true);
    setStatus("Saving…");
    try {
      const response = await fetch("/api/tickets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ description }),
      });
      if (!response.ok) throw new Error();
      const ticket = await response.json();
      setStatus("Ticket saved · " + ticket.id + " · Pending triage");
      form.reset();
    } catch {
      setStatus("Could not save the ticket. Check the API and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <header className="flex items-center gap-3 border-b pb-6 text-xl font-semibold">
        <span aria-hidden className="core">
          <i />
          <i />
          <i />
        </span>
        Cliff
      </header>
      <h1 className="mb-8 mt-20 text-4xl font-medium tracking-tight">
        New investigation
      </h1>
      <form onSubmit={submit} className="grid gap-4">
        <label htmlFor="description">What went wrong?</label>
        <textarea
          id="description"
          name="description"
          required
          maxLength={8000}
          placeholder="Include steps to reproduce, expected behavior and what happened."
          className="min-h-48 rounded-lg border p-5"
        />
        <button
          disabled={busy}
          className="justify-self-end rounded-md px-5 py-3 disabled:opacity-60"
        >
          Submit ticket
        </button>
        <p role="status" className="break-all font-mono text-sm">
          {status}
        </p>
      </form>
    </main>
  );
}
