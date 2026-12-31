"use client";
import { demo, demoFetch } from "./demo";
import { info as summary } from "./thread-schema";
import { z } from "zod";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { useSession } from "./workspace";

const s = z.string(),
  n = z.number(),
  id = s.regex(/^[0-9a-f]{32}$/),
  datetime = s.pipe(z.string().refine((v) => Number.isFinite(Date.parse(v))));
export const sessionInfo = z.object({
  capability: z.enum(["engineer", "support", "preview", "demo"]),
  scopes: z.array(s),
});
export const receipt = z.object({ id: s.min(1), state: s.optional() });
export const run = z.object({
  id,
  ticket: id,
  state: s,
  created: datetime,
  scope: s,
  reason: s.nullish(),
  stage: s.nullish(),
  usage: z.record(s, n).nullish(),
  simulated: z.boolean().nullish(),
});
export const ticket = z.object({
  id,
  description: s,
  conversation: summary.nullish(),
  created: datetime,
  investigations: z.array(run).default([]),
});
export const binding = z
  .object({ baseline: s, digest: s, revision: s, proof: s })
  .strict();
export const decision = z.object({
  binding,
  actor: s,
  comment: s,
  created: datetime,
  decision: z.enum(["approve", "reject"]),
});
export const proposal = binding.extend({ diff: s, status: s });
export const assessment = z.object({
  description: s,
  stage: s,
  execution: s,
  provider: s,
  baseline: s,
  candidate: s.nullable(),
  risk: s.optional(),
  triage: z.object({ expected: s, observed: s, feature: s }).nullish(),
  proposed_causes: z.array(
    z.object({
      cause: s,
      path: s,
      source: n.optional(),
      observation: n.optional(),
    }),
  ),
  proposed_edits: z.array(z.object({ summary: s, risk: s })),
  observations: z
    .array(z.object({ id: n, tool: s, result: s.optional() }))
    .optional(),
  validation: z
    .array(z.object({ id: n, tool: s, result: s.optional() }))
    .optional(),
});
export const review = z.object({
  stage: s,
  verified: z.boolean(),
  report: assessment,
  change: proposal,
  decision: decision.nullable(),
});
const invocation = z.object({
  operation: s,
  output: s,
  classification: s,
  exit_code: n,
  timestamp: n.optional(),
  candidate: s.optional(),
  artifacts: z.record(s, n).optional(),
});
export const evidence = z.object({
  tools: z.array(invocation),
  artifacts: z.array(z.object({ id, digest: s, size: n })),
});
export const tests = z.array(
  z.object({ position: n, observation: invocation }),
);
export const release = z.object({
  id,
  state: s,
  created: datetime,
  run: id,
  candidate: s,
  previous: s,
  actor: s,
  detail: s,
});
export const target = z.object({
  revision: s.nullable(),
  run: s.nullable(),
  baseline: s,
  ready: z.boolean(),
  busy: z.boolean(),
});
export type Run = z.infer<typeof run>;
export type Ticket = z.infer<typeof ticket>;
export type Binding = z.infer<typeof binding>;
export type Review = z.infer<typeof review>;
export type Evidence = z.infer<typeof evidence>;
export type Release = z.infer<typeof release>;
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export function failure(status: number) {
  return new ApiError(
    status,
    (
      {
        401: "Access expired or invalid. Sign out and enter a valid token.",
        403: "Engineer access required.",
        404: "No matching record is available.",
        409: "State or evidence changed. Refresh before acting.",
        422: "Check your inputs and try again.",
      } as Record<number, string>
    )[status] ?? "The API is unavailable. Check your connection.",
  );
}

export function access(token: string): HeadersInit {
  return token ? { Authorization: "Bearer " + token } : {};
}
export async function fetchRecord<T>(
  path: string,
  schema: z.ZodType<T>,
  token: string,
  signal?: AbortSignal,
  body?: object,
  method?: "DELETE",
): Promise<T> {
  try {
    const response = await (demo ? demoFetch : fetch)("/api/" + path, {
      method: method ?? (body ? "POST" : "GET"),
      headers: {
        ...access(token),
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: signal ?? AbortSignal.timeout(30000),
      cache: "no-store",
      redirect: "error",
    });
    if (!response.ok) throw failure(response.status);
    const result = schema.safeParse(await response.json());
    if (!result.success)
      throw new ApiError(
        502,
        "Unexpected response. Refresh to check the saved record.",
      );
    return result.data;
  } catch (err) {
    if (signal?.aborted || err instanceof ApiError) throw err;
    throw new ApiError(
      0,
      "The API is unavailable. Check the connection and refresh before retrying.",
    );
  }
}

export function useData<T>(
  path: string,
  schema: z.ZodType<T>,
  enabled = true,
  watch = false,
) {
  const { token } = useSession();
  return useQuery<T, Error>({
    queryKey: [path],
    enabled: !!token && enabled,
    retry: false,
    refetchInterval: watch ? 12000 : false,
    queryFn: ({ signal }) => fetchRecord(path, schema, token, signal),
  });
}
export function useActor() {
  return useData("session", sessionInfo);
}
export function useCommand<T, Body extends object>(
  path: string,
  response: z.ZodType<T>,
  success: (item: T) => void,
) {
  const { token } = useSession();
  const cache = useQueryClient();
  return useMutation({
    mutationKey: [path],
    retry: false,
    mutationFn: (body: Body) =>
      fetchRecord(path, response, token, undefined, body),
    onSuccess: success,
    onSettled: () => {
      if (cache.isMutating()) void cache.invalidateQueries();
    },
  });
}
export function pretty(value: string) {
  return value.replaceAll("_", " ");
}
export const active = new Set(["queued", "running", "cancelling"]);
export const pending = "awaiting_engineer_review";
export function explain(state: string, reason?: string | null) {
  if (reason === "provider_configuration")
    return "The model provider is not configured. Ask the operator to check Gemini settings before starting another run.";
  if (reason === "worker_error")
    return "The worker stopped before it could finish. Check the operator logs before retrying.";
  const descriptions: Record<string, string> = {
    triaging: "Ticket received. Choose a scope when ready to investigate.",
    queued: "Waiting for the investigation worker.",
    running: "The controller is working on this ticket.",
    cancelling: "Waiting for the sandbox to stop.",
    cancelled: "Work was cancelled. Existing evidence is retained.",
    interrupted:
      "The service restarted. The last saved observations are still available.",
    needs_more_information:
      "Ask the reporter for exact steps and what they expected.",
    not_a_software_defect: "Triage classified this as expected behavior.",
    unable_to_reproduce:
      "The investigation could not confirm the reported issue.",
    repair_validation_failed:
      "Validation failed. This change cannot proceed to approval.",
    awaiting_engineer_review: "A proposed repair is ready for inspection.",
    rejected:
      "An engineer rejected the proposal. Releasing this change is blocked.",
    approved: "Approved by an engineer. Release requires a separate decision.",
    approval_invalidated:
      "The live baseline changed. Start a new investigation.",
    releasing: "Mercury activation is in progress.",
    verified: "The local release passed post-release checks.",
    rolled_back:
      "Mercury restored the previous version after verification failed.",
    recovery_failed:
      "Restoration health is unknown. Stop releases and inspect Mercury.",
    release_interrupted:
      "Release was interrupted. Inspect the live revision before proceeding.",
    release_failed: "Release could not be completed. Inspect release history.",
    investigation_failed: "Investigation stopped before verification.",
  };
  return [descriptions[state] ?? pretty(state), reason && pretty(reason)]
    .filter(Boolean)
    .join(" · ");
}
