"use client";
import { DemoStrip } from "../demo-controls";
import { demo } from "../demo";
import { useRef, useState, FormEvent, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { z } from "zod";
import {
  ArrowLeft,
  Check,
  Plus,
  LogOut,
  MessageSquare,
  Lightbulb,
  Bug,
  CircleHelp,
  History,
  Inbox,
  ArrowUpRight,
} from "lucide-react";
import {
  Conversation,
  list,
  time,
  labels,
  StatusLine,
  portal,
  call,
  DeskError,
} from "../conversation";
import { ThemeButton } from "../workspace";
import { CliffCore } from "../core";

const errors = (e: Error) =>
  e instanceof DeskError
    ? e.message
    : "Check the workspace connection and try again.";
const choices = [
  {
    type: "problem",
    title: "Report a problem",
    icon: Bug,
    label: "What went wrong?",
    example: "Checkout rejects my saved address",
    guide: "Walk us through what happened, including any error message.",
    help: "What should have happened?",
    extra: "Which page, device or steps can help us reproduce it?",
  },
  {
    type: "feature",
    title: "Suggest a feature",
    icon: Lightbulb,
    label: "What would you like to do?",
    example: "Save products for later",
    guide: "What would this let you do that you can't do today?",
    help: "How would you know it works?",
    extra: "How are you doing this today?",
  },
  {
    type: "question",
    title: "Ask a question",
    icon: CircleHelp,
    label: "What would you like to know?",
    example: "Can I change a saved address?",
    guide: "Ask the Mercury engineering team a question.",
    help: "What are you trying to do?",
    extra: "Where did you get stuck?",
  },
  {
    type: "feedback",
    title: "Share feedback",
    icon: MessageSquare,
    label: "What caught your attention?",
    example: "The new filter is hard to find",
    guide: "Share what worked or what could be clearer.",
    help: "What would make this better?",
    extra: "Where did you notice it?",
  },
];
const threads = portal + "/threads";
function SignIn({ ready }: { ready: () => void }) {
  const [register, change] = useState(false);
  const sign = useMutation({
    mutationFn: (data: object) =>
      call(portal + "/session", z.object({ name: z.string() }), "", data),
    onSuccess: ready,
  });
  return (
    <main className="supportLogin">
      <div className="kicker">Mercury · Customer support</div>
      <h1>{register ? "Create your account" : "Welcome back"}</h1>
      <p>
        {register
          ? "Use a demo name so you can come back to your requests."
          : "Sign in to your Mercury support account to message the engineering team."}
      </p>
      <form
        className="entryform"
        onSubmit={(e) => {
          e.preventDefault();
          sign.mutate({
            ...Object.fromEntries(new FormData(e.currentTarget)),
            register,
          });
        }}
      >
        <label>
          Username
          <input
            name="handle"
            required
            autoComplete="username"
            minLength={3}
            maxLength={32}
            pattern="[a-zA-Z0-9_\\-]{3,32}"
            placeholder="e.g. alex_27"
          />
        </label>
        <label>
          Password
          <input
            name="password"
            type="password"
            autoComplete={register ? "new-password" : "current-password"}
            minLength={10}
            maxLength={128}
            required
            placeholder="At least 10 characters"
          />
        </label>
        {sign.error && <p role="alert">{errors(sign.error)}</p>}
        <button className="btn primary" disabled={sign.isPending}>
          {sign.isPending
            ? "Connecting…"
            : register
              ? "Create account"
              : "Sign in"}
        </button>
      </form>
      <button
        className="text-accent mt-4"
        onClick={() => {
          change(!register);
          sign.reset();
        }}
      >
        {register
          ? "Already registered? Sign in"
          : "First visit? Create an account"}
      </button>
      <p className="micro mt-6">
        Local demo · Use fictional details and a unique demo password.
      </p>
    </main>
  );
}
function Draft({
  sent,
  back,
}: {
  sent: (key: string) => void;
  back: () => void;
}) {
  const [choice, choose] = useState(choices[0]);
  const optional = useRef<Record<string, Record<string, string>>>({});
  const expectedField = ["problem", "feature"].includes(choice.type);
  const [subject, name] = useState("");
  const [parts, fill] = useState<Record<string, string>>({});
  const heading = useRef<HTMLHeadingElement>(null);
  const [step, next] = useState(0);
  const save = useMutation({
    mutationFn: (value: object) =>
      call(threads, z.object({ id: z.string() }), "", value),
    onSuccess: ({ id }) => sent(id),
  });
  function switchStep(to: number) {
    next(to);
    requestAnimationFrame(() => {
      heading.current?.focus();
      heading.current?.scrollIntoView({ block: "nearest" });
    });
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    if (subject.trim().length < 2 || !parts.body?.trim()) return;
    if (!save.isPending)
      save.mutate({
        subject: subject.trim(),
        kind: choice.type,
        body: parts.body.trim(),
        ...(expectedField && parts.expected?.trim()
          ? { expected: parts.expected.trim() }
          : {}),
        ...(parts.context?.trim() ? { context: parts.context.trim() } : {}),
      });
  }
  return (
    <form onSubmit={submit} className="draftForm">
      <button
        type="button"
        className="deskBack"
        onClick={() => (step ? switchStep(0) : back())}
      >
        <ArrowLeft />
        {step ? "Edit request" : "My requests"}
      </button>
      <h1 ref={heading} tabIndex={-1}>
        {step ? "Add details" : "How can we help?"}
      </h1>
      <p className="text-muted">
        {step
          ? "These details are optional. You can also reply after sending."
          : "Describe it once. Mercury engineering will reply here."}
      </p>
      {!step ? (
        <>
          <fieldset className="kindgrid">
            <legend className="sr-only">Request type</legend>
            {choices.map((c) => (
              <button
                key={c.type}
                type="button"
                className="kindOption"
                aria-pressed={choice === c}
                onClick={() => {
                  if (c !== choice) {
                    choose(c);
                    optional.current[choice.type] = parts;
                    fill({
                      ...optional.current[c.type],
                      body: parts.body ?? "",
                    });
                  }
                }}
              >
                <c.icon />
                {c.title}
                {choice === c && <Check className="ml-auto" />}
              </button>
            ))}
          </fieldset>
          <label>
            Subject
            <input
              name="subject"
              minLength={2}
              required
              maxLength={120}
              autoComplete="off"
              value={subject}
              onChange={(e) => name(e.target.value)}
              placeholder={choice.example}
              aria-describedby="subject-help"
            />
          </label>
          <small id="subject-help" className="text-muted">
            {choice.type === "problem"
              ? "Mention the action and what went wrong."
              : choice.type === "feature"
                ? "Name the task you want to do."
                : choice.type === "question"
                  ? "Write your question in a few words."
                  : "Name the part of Mercury you used."}{" "}
            Your name is included automatically.
          </small>
          <label>
            {choice.type === "question"
              ? "What have you tried so far?"
              : choice.type === "feature"
                ? "How would you use this?"
                : choice.label}
            <textarea
              name="body"
              required
              maxLength={2400}
              rows={4}
              placeholder={
                choice.type === "question"
                  ? "Tell us what you are trying to do or where you got stuck."
                  : choice.guide
              }
              aria-describedby="body-help"
              value={parts.body ?? ""}
              onChange={(e) => fill({ ...parts, body: e.target.value })}
            />
          </label>
          <small className="text-muted" id="body-help">
            {step
              ? ""
              : "Send now, or add optional details. You can also reply later."}
          </small>
        </>
      ) : (
        <>
          <div className="requestPreview" aria-label="Request preview">
            <span>{choice.title}</span>
            <strong>{subject}</strong>
            <p className="whitespace-pre-wrap break-words">{parts.body}</p>
          </div>
          {[
            ...(expectedField ? [["expected", choice.help]] : []),
            ["context", choice.extra],
          ].map(([k, v]) => (
            <label key={k}>
              {v}
              <textarea
                rows={2}
                maxLength={1000}
                value={parts[k] ?? ""}
                onChange={(e) => fill({ ...parts, [k]: e.target.value })}
              />
            </label>
          ))}
        </>
      )}
      {save.error && <p role="alert">{errors(save.error)}</p>}
      <div className="draftfoot">
        <span>Leave out passwords and personal details.</span>
        <div className="draftActions">
          {!step && (
            <button
              type="button"
              className="btn"
              disabled={
                save.isPending ||
                subject.trim().length < 2 ||
                !parts.body?.trim()
              }
              aria-label="Add details"
              onClick={() => switchStep(1)}
            >
              Add details <span className="text-muted">(optional)</span>
            </button>
          )}
          <button
            className="btn primary"
            disabled={
              save.isPending || subject.trim().length < 2 || !parts.body?.trim()
            }
          >
            {save.isPending ? "Sending..." : "Send request"} <ArrowUpRight />
          </button>
        </div>
      </div>
    </form>
  );
}

export default function Mercury() {
  const qc = useQueryClient();
  const [selection, open] = useState<string | null>(null);
  const [draft, writing] = useState(false);
  const [released, updates] = useState(false);
  const [msg, inform] = useState("");
  const me = useQuery({
    queryKey: [threads],
    queryFn: ({ signal }) => call(threads, list, "", undefined, false, signal),
    retry: false,
    refetchInterval: (q) =>
      q.state.error instanceof DeskError && q.state.error.status === 401
        ? false
        : 4000,
    staleTime: 0,
  });
  const close = () => {
    sessionStorage.removeItem("mercury.active");
    open("");
    writing(false);
    updates(false);
    inform("");
  };
  const logOut = useMutation({
    mutationFn: () =>
      call(
        portal + "/session",
        z.object({ ok: z.boolean() }),
        "",
        undefined,
        true,
      ),
    onSuccess: () => {
      close();
      qc.removeQueries({
        predicate: (q) =>
          String(q.queryKey[0]).startsWith(portal + "/threads/"),
      });
      qc.resetQueries({ queryKey: [threads] });
    },
  });
  const user = me.data;
  const active =
    selection ??
    (user && typeof window !== "undefined"
      ? user.items.find(
          (item) => item.id === window.sessionStorage.getItem("mercury.active"),
        )?.id
      : undefined);
  const blocked = me.error instanceof DeskError && me.error.status === 401;
  const rows =
    user?.items.filter((r) => !released || r.progress === "Fix available") ??
    [];
  useEffect(() => {
    if (blocked)
      qc.removeQueries({ queryKey: [threads], exact: false, type: "inactive" });
  }, [blocked, qc]);
  function show(id: string) {
    writing(false);
    sessionStorage.setItem("mercury.active", id);
    open(id);
    inform("");
  }
  return (
    <div className="portal">
      {demo && <DemoStrip />}
      <header className="customerbar">
        <Link className="brand" href="/">
          cliff<span>.</span>
        </Link>
        <span className="storemark">Mercury</span>
        <div className="flex gap-2 items-center ml-auto">
          {user && !blocked && (
            <>
              <span className="identityTag">{user.name}</span>
              {!demo &&
                (process.env.NODE_ENV !== "development" ||
                  process.env.NEXT_PUBLIC_CLIFF_LOCAL_PREVIEW !== "1" ||
                  user.name !== "demo-customer") && (
                  <button
                    className="btn"
                    onClick={() => logOut.mutate()}
                    disabled={logOut.isPending}
                    aria-label="Sign out"
                  >
                    <LogOut />
                    <span className="hidden sm:inline">Sign out</span>
                  </button>
                )}
            </>
          )}
          <ThemeButton />
        </div>
      </header>
      {logOut.error && <p role="alert">{errors(logOut.error)}</p>}
      {blocked ? (
        <SignIn
          ready={() => {
            close();
            qc.resetQueries({ queryKey: [threads] });
          }}
        />
      ) : !user ? (
        <main className="supportLogin">
          {me.isError ? (
            <button className="btn" onClick={() => me.refetch()}>
              Unable to connect. Retry
            </button>
          ) : (
            <p role="status">Opening Mercury…</p>
          )}
        </main>
      ) : (
        <main className={"portalBody " + (active || draft ? "reading" : "")}>
          <aside aria-label="Customer navigation">
            <div className="sideTitle">
              <span className="kicker">Mercury support</span>
              <h1>My requests</h1>
            </div>
            <button
              className="btn primary w-full"
              onClick={() => {
                close();
                writing(true);
              }}
            >
              <Plus />
              New request
            </button>
            <div className="portalTabs">
              <button aria-pressed={!released} onClick={close}>
                <Inbox />
                Messages
              </button>
              <button
                aria-pressed={released}
                onClick={() => {
                  close();
                  updates(true);
                }}
              >
                <History />
                Released fixes
              </button>
            </div>
            {me.isError && (
              <button className="text-accent" onClick={() => me.refetch()}>
                Offline · Retry
              </button>
            )}
            {rows.map((r) => (
              <button
                type="button"
                className="requestRow"
                key={r.id}
                aria-current={active === r.id ? "page" : undefined}
                onClick={() => show(r.id)}
              >
                <div>
                  <span>{labels[r.kind]}</span>
                  <time>{time(r.updated)}</time>
                </div>
                <strong>{r.subject}</strong>
                {(r.can_confirm || r.status === "waiting") && (
                  <span className="responseNeeded">
                    {r.can_confirm ? "Try the fix" : "Your reply is needed"}
                  </span>
                )}
                <p className="truncate">
                  {r.sender === "customer" ? "You: " : "Team: "}
                  {r.last}
                </p>
                <StatusLine item={r} />
              </button>
            ))}
            {!rows.length && (
              <p className="mt-5 text-muted">
                {released
                  ? "When a fix for one of your reports ships, you’ll see it here."
                  : "No requests yet. Start a conversation with the team."}
              </p>
            )}
          </aside>
          <div className="readingPane">
            {draft ? (
              <Draft
                back={close}
                sent={(key) => {
                  show(key);
                  inform(
                    "Sent. You can return to this conversation under My requests.",
                  );
                  me.refetch();
                }}
              />
            ) : active ? (
              <>
                <button className="deskBack" onClick={close}>
                  <ArrowLeft />
                  My requests
                </button>
                {msg && (
                  <p className="text-accent" role="status">
                    {msg}
                  </p>
                )}
                <Conversation key={active} id={active} />
              </>
            ) : (
              <div className="customerBlank">
                <CliffCore />
                <h2>
                  {released
                    ? "Release updates"
                    : rows.length
                      ? "Pick up a conversation"
                      : "Talk to the Mercury team"}
                </h2>
                <p>
                  {released
                    ? "Updates are tied to your own reports."
                    : rows.length
                      ? "Select a request to see the latest replies or add a detail."
                      : "Report a problem, ask a question or suggest something you’d like us to build."}
                </p>
                {rows.length ? (
                  <button
                    className="btn outline"
                    onClick={() => show(rows[0].id)}
                  >
                    Open latest request
                  </button>
                ) : (
                  !released && (
                    <button
                      className="btn outline"
                      onClick={() => writing(true)}
                    >
                      Start a request
                    </button>
                  )
                )}
              </div>
            )}
          </div>
        </main>
      )}
    </div>
  );
}
