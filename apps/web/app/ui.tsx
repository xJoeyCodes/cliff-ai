"use client";
import { Slot } from "@radix-ui/react-slot";
import * as Dialog from "@radix-ui/react-dialog";
import * as Tabs from "@radix-ui/react-tabs";
import { motion } from "motion/react";
import { X, LoaderCircle, CheckCircle2, ChevronRight } from "lucide-react";
import type { ReactNode, ComponentProps } from "react";

export function Button({
  variant = "ghost",
  asChild,
  className = "",
  ...props
}: ComponentProps<"button"> & {
  variant?: "ghost" | "primary" | "outline" | "icon";
  asChild?: boolean;
}) {
  const Element = asChild ? Slot : "button";
  return <Element className={"btn " + variant + " " + className} {...props} />;
}
export function Input(props: ComponentProps<"input">) {
  return <input {...props} />;
}
export function Modal({
  trigger,
  title,
  children,
  drawer = false,
  open,
  onOpenChange,
}: {
  trigger: ReactNode;
  title: string;
  children: ReactNode;
  drawer?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-30 bg-black/30" />
        <Dialog.Content
          aria-describedby={undefined}
          className={
            "fixed z-40 overflow-auto bg-surface shadow-xl " +
            (drawer
              ? "inset-y-0 left-0 w-[min(86vw,280px)] p-4"
              : "left-1/2 top-1/2 max-h-[90dvh] w-[min(92vw,420px)] -translate-x-1/2 -translate-y-1/2 rounded-sheet p-6")
          }
        >
          <header className="mb-5 flex items-center justify-between">
            <Dialog.Title className="text-lg font-semibold">
              {title}
            </Dialog.Title>
            <Dialog.Close asChild>
              <Button variant="icon" aria-label="Close">
                <X />
              </Button>
            </Dialog.Close>
          </header>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
export function Sections({ items }: { items: Record<string, ReactNode> }) {
  const names = Object.keys(items);
  return (
    <Tabs.Root defaultValue={names[0]}>
      <Tabs.List
        aria-label="Investigation views"
        className="mb-6 flex gap-6 border-b"
      >
        {names.map((name) => (
          <Tabs.Trigger
            className="border-b-2 border-transparent pb-3 text-muted data-[state=active]:border-accent data-[state=active]:text-accent"
            key={name}
            value={name}
          >
            {name}
          </Tabs.Trigger>
        ))}
      </Tabs.List>
      {names.map((name) => (
        <Tabs.Content key={name} value={name}>
          {items[name]}
        </Tabs.Content>
      ))}
    </Tabs.Root>
  );
}
export function Toast({ message }: { message: string }) {
  return (
    <div
      role="status"
      className="fixed bottom-4 left-1/2 z-50 w-max max-w-[94vw] pointer-events-none -translate-x-1/2"
    >
      {message && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="flex items-center gap-2 rounded-control border bg-surface px-4 py-3 shadow-lg font-mono text-xs break-all"
        >
          <CheckCircle2 />
          {message}
        </motion.div>
      )}
    </div>
  );
}
export function Notice({
  title,
  children,
  retry,
}: {
  title: string;
  children?: ReactNode;
  retry?: () => void;
}) {
  return (
    <section className="py-12 text-center">
      <h2>{title}</h2>
      <div className="mt-2 text-muted">{children}</div>
      {retry && (
        <Button variant="outline" className="mt-5" onClick={retry}>
          Try again
        </Button>
      )}
    </section>
  );
}
export function Loading() {
  return (
    <div
      aria-live="polite"
      className="flex items-center gap-2 py-10 text-muted"
    >
      <LoaderCircle className="motion-safe:animate-spin" />
      Loading…
    </div>
  );
}
export function Section({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="grid min-w-0 gap-3 border-b py-6">
      <h2>{title}</h2>
      {children}
    </section>
  );
}
export function Code({ children }: { children: string }) {
  return (
    <pre
      tabIndex={0}
      className="rounded-control border bg-surface p-4 font-mono text-[13px]"
    >
      <code>{children}</code>
    </pre>
  );
}
export function Output({
  title,
  children,
}: {
  title: string;
  children: string;
}) {
  return (
    <details className="min-w-0">
      <summary className="flex items-center gap-2 py-2 font-mono text-xs">
        <ChevronRight />
        {title}
      </summary>
      <Code>{children}</Code>
    </details>
  );
}
export function Status({ value }: { value: string }) {
  const tone =
    /approved|verified/.test(value) && !value.includes("invalid")
      ? "success"
      : /failed|rejected|error|invalid/.test(value)
        ? "failure"
        : /review|interrupted|cancel|blocked|rolled_back/.test(value)
          ? "warning"
          : "primary";
  return (
    <span
      style={{ color: "var(--" + tone + ")" }}
      className="inline-flex items-center gap-2 text-[13px]"
    >
      <span aria-hidden className="size-1.5 rounded-full bg-current" />
      {value.replaceAll("_", " ")}
    </span>
  );
}
export function ReviewControls({
  expanded,
  onInspect,
}: {
  expanded: boolean;
  onInspect: () => void;
}) {
  return (
    <Button variant="outline" aria-expanded={expanded} onClick={onInspect}>
      {expanded ? "Hide diff" : "Inspect exact diff"}
    </Button>
  );
}
