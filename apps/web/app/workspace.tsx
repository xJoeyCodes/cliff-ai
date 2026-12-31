"use client";
import { DemoStrip } from "./demo-controls";
import { demo } from "./demo";
import "./rail.css";
import { fetchRecord, sessionInfo } from "./client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  createContext,
  useContext,
  useState,
  useEffect,
  useRef,
  type ReactNode,
} from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Inbox,
  Layers3,
  GitPullRequest,
  PackageCheck,
  Settings2,
  PanelLeft,
  Menu,
  Moon,
  Sun,
  ChevronRight,
  LogIn,
  LogOut,
  BookOpen,
  ArrowUpRight,
} from "lucide-react";
import { Button, Input, Modal, Toast } from "./ui";

const links = [
  ["inbox", "Inbox", Inbox],
  ["investigations", "Investigations", Layers3],
  ["reviews", "Reviews", GitPullRequest],
  ["releases", "Releases", PackageCheck],
  ["settings", "Settings", Settings2],
] as const;
const Session = createContext<{
  token: string;
  notify: (text: string) => void;
  setSession: (
    token: string,
    info?: { capability: string; scopes: string[] },
  ) => void;
}>({ token: "", notify: String, setSession: String });

export function useSession() {
  return useContext(Session);
}

const previewToken = demo
  ? "browser-example"
  : process.env.NODE_ENV === "development" &&
      process.env.NEXT_PUBLIC_CLIFF_LOCAL_PREVIEW === "1"
    ? "local-preview"
    : "";

export function Account() {
  if (demo) return <span>Demo engineer</span>;
  return <OperatorAccount />;
}
function OperatorAccount() {
  const { token, setSession } = useSession();
  const [open, show] = useState(false);
  const [checking, check] = useState(false);
  const [failure, fail] = useState("");
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  return token && token !== previewToken ? (
    <Button className="w-full justify-start!" onClick={() => setSession("")}>
      <LogOut />
      Sign out
    </Button>
  ) : (
    <Modal
      title="Sign in"
      open={open}
      onOpenChange={(value) => {
        if (!value) request.current?.abort();
        fail("");
        show(value);
      }}
      trigger={
        <Button className="nav">
          <LogIn />
          Sign in
        </Button>
      }
    >
      <form
        className="grid gap-4"
        onSubmit={async (event) => {
          event.preventDefault();
          if (checking) return;
          const token = String(
            new FormData(event.currentTarget).get("token"),
          ).trim();
          const controller = new AbortController();
          request.current = controller;
          check(true);
          fail("");
          try {
            const user = await fetchRecord(
              "session",
              sessionInfo,
              token,
              AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]),
            );
            if (!controller.signal.aborted) {
              setSession(token, user);
              show(false);
            }
          } catch (error) {
            if (!controller.signal.aborted)
              fail(
                error instanceof Error && error.message.includes("token")
                  ? "Unrecognized access token. Check your credentials."
                  : "Cannot verify access. Check the operator API.",
              );
          } finally {
            check(false);
          }
        }}
      >
        <label className="grid gap-2">
          Demo access token
          <Input
            name="token"
            type="password"
            autoComplete="off"
            required
            pattern="\S{16,}"
          />
        </label>
        <p className="text-[13px] text-muted">
          Use your operator token. Cliff validates access on each request.
          Refreshing clears this session.
        </p>
        {failure && (
          <p role="alert" className="text-[var(--failure)]">
            {failure}
          </p>
        )}
        <Button variant="primary" disabled={checking}>
          {checking ? "Checking access..." : "Use token"}
        </Button>
      </form>
    </Modal>
  );
}

export function ThemeButton() {
  return (
    <Button
      variant="icon"
      className="theme"
      aria-label="Switch theme"
      title="Switch theme"
      onClick={() => {
        const root = document.documentElement;
        const theme = root.dataset.theme === "obsidian" ? "stone" : "obsidian";
        root.dataset.theme = theme;
        try {
          localStorage.setItem("cliff.theme", theme);
        } catch {}
      }}
    >
      <Moon />
      <Sun />
    </Button>
  );
}

export default function Workspace({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [compact, toggle] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [message, toast] = useState("");
  const [session, set] = useState({
    token: previewToken,
    query: new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: 15000 } },
    }),
  });
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [, route, detail] = pathname.split("/");
  const current = links.find(([href]) => href === route)?.[1] ?? "Engineering";
  function notify(value: string) {
    clearTimeout(timer.current);
    toast(value);
    timer.current = setTimeout(() => toast(""), 3300);
  }
  function setSession(
    token: string,
    info?: { capability: string; scopes: string[] },
  ) {
    session.query.clear();
    const query = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: 15000 } },
    });
    if (info) query.setQueryData(["session"], info);
    set({ token: token || previewToken, query });
    notify(token ? "Signed in as " + info?.capability : "Signed out");
    setDrawer(false);
  }
  useEffect(() => {
    return () => clearTimeout(timer.current);
  }, []);
  function sidebar(small: boolean) {
    return (
      <div
        className="railContent"
        onClick={(event) => {
          if ((event.target as Element).closest("a")) setDrawer(false);
        }}
      >
        {!small && (
          <header className="railHeader">
            <Link aria-label="Cliff home" href="/" className="brand">
              cliff<span>.</span>
            </Link>
            <Button
              variant="icon"
              aria-label="Collapse sidebar"
              onClick={() => toggle(true)}
            >
              <PanelLeft />
            </Button>
          </header>
        )}
        <div className="mt-6 mb-1 px-3 text-xs font-medium text-muted">
          Mercury &middot; Engineering
        </div>
        <nav aria-label="Workspace" className="grid gap-1">
          {links.slice(0, -1).map(([href, label, Icon]) => (
            <Link
              key={href}
              className="nav"
              href={"/" + href}
              aria-current={href === route ? "page" : undefined}
            >
              <Icon />
              {label}
            </Link>
          ))}
        </nav>
        <div className="mt-auto grid gap-1 pt-12">
          <Link
            className="nav"
            aria-current={route === "settings" ? "page" : undefined}
            href="/settings"
          >
            <Settings2 />
            Settings
          </Link>
          <Link className="nav" href="/">
            Switch workspace
          </Link>
          <div className="mt-2 border-t pt-3">
            {(!previewToken || session.token !== previewToken) && <Account />}
          </div>
        </div>
      </div>
    );
  }
  if (["/", "/shop", "/mercury"].includes(pathname))
    return (
      <Session.Provider value={{ token: "", notify, setSession }}>
        <QueryClientProvider client={session.query}>
          {children}
        </QueryClientProvider>
      </Session.Provider>
    );
  return (
    <Session.Provider value={{ token: session.token, notify, setSession }}>
      <QueryClientProvider client={session.query}>
        <a
          href="#content"
          className="sr-only focus:not-sr-only focus:fixed focus:z-50 focus:bg-surface focus:p-3"
        >
          Skip to workspace
        </a>
        {demo && <DemoStrip />}
        <div className={"frame " + (compact ? "narrow" : "")}>
          <aside className="rail">{sidebar(false)}</aside>
          <div className="min-w-0">
            <header className="bar">
              <div className="flex items-center gap-2">
                <div className="mobileNav">
                  <Modal
                    drawer
                    title="cliff."
                    open={drawer}
                    onOpenChange={setDrawer}
                    trigger={
                      <Button variant="icon" aria-label="Open navigation">
                        <Menu />
                      </Button>
                    }
                  >
                    {sidebar(true)}
                  </Modal>
                </div>
                {compact && (
                  <Button
                    className="desktopNav"
                    variant="icon"
                    aria-label="Expand sidebar"
                    onClick={() => toggle(false)}
                  >
                    <PanelLeft />
                  </Button>
                )}
                <nav className="areaTrail" aria-label="Breadcrumb">
                  <Link
                    href="/"
                    className="text-muted"
                    aria-label="Mercury workspace switcher"
                  >
                    Mercury
                  </Link>
                  <ChevronRight aria-hidden size={13} className="opacity-60" />
                  {detail ? (
                    <>
                      <Link
                        className="parentQueue"
                        href={"/" + route}
                        scroll={false}
                      >
                        {current}
                      </Link>
                      <ChevronRight
                        aria-hidden
                        size={13}
                        className="opacity-60"
                      />
                      <span aria-current="page">
                        {route === "inbox"
                          ? "Conversation"
                          : route === "reviews"
                            ? "Change"
                            : route === "releases"
                              ? "Release"
                              : "Run"}
                      </span>
                    </>
                  ) : (
                    <span aria-current="page">Engineering</span>
                  )}
                </nav>
              </div>
              <div className="flex items-center gap-1">
                <ThemeButton />
                <Modal
                  title="Workspace guide"
                  trigger={
                    <Button
                      variant="icon"
                      aria-label="Workspace guide"
                      title="Workspace guide"
                    >
                      <BookOpen />
                    </Button>
                  }
                >
                  <p className="mb-4">
                    Describe a defect with synthetic data. Engineers can start
                    an investigation from the inbox, inspect a repair in Reviews
                    and authorize a separate local release.
                  </p>
                  <Button asChild variant="outline">
                    <a
                      href="http://127.0.0.1:8000/docs"
                      target="_blank"
                      rel="noreferrer"
                    >
                      API reference
                      <ArrowUpRight />
                    </a>
                  </Button>
                </Modal>
              </div>
            </header>
            <main id="content" tabIndex={-1} className="outline-none">
              <div
                key={route === "inbox" ? "inbox" : pathname}
                className="workspaceView"
              >
                {children}
              </div>
            </main>
          </div>
        </div>
        <Toast message={message} />
      </QueryClientProvider>
    </Session.Provider>
  );
}
