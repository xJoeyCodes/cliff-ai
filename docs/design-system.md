# Cliff workspace

Cliff is a local engineering desk. The ticket intake gives a reporter one clear action. An investigation gives an engineer the original report, a proposed explanation and the observations needed to challenge it. Keep model proposals, simulation labels and controller results distinguishable in both themes.

## Identity

Use the lowercase wordmark **cliff.** with tight tracking and a blue full stop. Cliff Core marks the intake, run summary and individual release. The sculpture uses the workspace blue and a copper seam. Its smaller size keeps the status and next action prominent.

[Stone intake](previews/core-stone.png) ? [Mobile approval](previews/core-approval.png) ? [Release failure](previews/core-recovery.png) ? [Verified release](previews/core-verified.png)

These screenshots use synthetic data. The approval and release previews show read-only browser fixtures, including a decision-enabled view for dialog testing. The application derives authorization and deployment state from the controller.

## Primitives and tokens

[Global CSS](../apps/web/app/globals.css) holds theme-independent geometry, interaction timing and the Stone and Obsidian palettes. Tailwind v4 exposes semantic utilities through @theme inline. [The UI source](../apps/web/app/ui.tsx) owns the locally customized shadcn-style primitives built on Radix Slot, Dialog and Tabs. Lucide icons provide navigation, disclosure and action cues. Keep text for outcomes. A dot alone cannot communicate success or failure.

| Role | Stone | Obsidian |
| --- | --- | --- |
| Canvas | #F5F5F2 | #121417 |
| Surface | #FFFFFF | #191C21 |
| Sidebar | #F0F0EC | #15181C |
| Border | #DEDED9 | #30343B |
| Primary text | #24282B | #E5E8EB |
| Secondary | #72746F | #9CA3AD |
| Muted copy | #60635E | #9CA3AD |
| Accent and active | #335E99 | #92B6EF |
| Success | #16643C | #83D9A9 |
| Warning | #804800 | #F3C675 |
| Failure | #A02B32 | #FF989F |

Start in Stone. Apply the saved choice before paint using the cliff.theme preference. Storage failures leave the theme switch usable in the current document. Reserve the lighter Stone secondary for details like hover borders. Normal descriptive text uses muted copy. Primary, muted, accent, success, warning and failure text measured at least 5.3:1 across the three base surfaces. Avoid color-only feedback. Selected tabs have an underline and the current route has a tinted fill and aria-current.

## Reading and interaction

- Geist Sans sets prose, forms and controls at 14–15px. Page headings range from 24 to 29px with tight tracking. Use 17px section headings and 12–13px supporting copy. Geist Mono marks identifiers, dates, source paths, patches and command output.
- Start with a 4px increment. Separate related controls by 8–12px and report sections by 24px padding and a hairline. Use 8px control corners, 16px sheets, a soft composer shadow and stronger elevation for overlays.
- A 232px collapsible rail holds the main destinations. At 900px and below the menu opens a modal drawer. Wide reports reserve a 228px context column. At 1120px and below that information moves below the report. At 600px and below ticket rows place status under the subject. Technical output scrolls inside the report.
- Alt+N targets intake. Tab exposes a skip link and a two-pixel accent outline. Escape dismisses an open dialog and returns focus to its trigger. Use arrow keys in a report tab list. The original ticket stays available from the report.
- CSS transitions and Motion use approximately 160ms with cubic-bezier(0.2, 0.7, 0.2, 1). Respect reduced motion. Keep the Core still when motion is reduced. A save receipt, retry action and restored focus communicate outcomes independently of movement.
- The theme survives refresh. The bearer token lives in the client session in memory. On sign-out the TanStack Query cache is cleared. Use a trusted local browser, synthetic data and the operator API guidance in [backend.md](backend.md).

## Investigation workspace

Intake keeps the observed issue required and exposes optional expected behavior and context. It serializes the three fields into one bounded description, keeping the existing FastAPI contract. If a request fails, the form retains the draft. The receipt contains the server ID. Use synthetic reports. The intake API currently accepts text only.

Sign in with a local bearer from the demo controller. Only the theme survives a refresh in browser storage. The operator token stays in memory. The session endpoint reports capabilities. A user who reloads a protected deep link can sign back in and recover the state and timeline from the controller. Sign-out clears the session query cache. Keep credentials outside build-time environment variables, URLs, fixture content and logs. Use a trusted loopback browser. The same-origin Next.js rewrite passes authenticated requests to the API.

The inbox search applies to persisted descriptions and identifiers. Queue filtering happens before pagination. The local status dropdown filters the returned page. Investigation and review rows use the API's recorded histories. The initial intake ID is also the first attempt ID. Starting a later run always follows the returned run ID. Scope is chosen by the engineer from the session's authorized values. Starting or cancelling never follows automatically from merely opening a ticket.

Timeline entries use recorded timestamps and event IDs. A bearer-authenticated fetch streams SSE frames. Retry uses Last-Event-ID for the current stream, ignores previously accepted IDs, backs off to 12 seconds, and aborts on unmount. Heartbeats carry no progress. Cursor replay restarts at the beginning on fresh page load. A 204 indicates exhausted terminal history. Only the scrollable log follows new entries. Scrolling up suspends following. Jump to latest resumes it. A periodic query refresh reconciles durable state even after a controller stops streaming. There are no invented percentages or estimated token counts.

The report puts status, current activity, ticket context and proposed findings in the first view. Source and observation references are zero-based evidence indexes. Expand individual calls for their exact output. An authenticated image request checks SHA-256 before disclosing its PNG and revokes temporary object URLs on close. The Tests tab separates the reproducer on the original revision, the reproducer on the edited revision and the existing suite. An expected baseline assertion failure is still recorded as failed. Empty output and absent verification cannot qualify as passing.

Cliff uses a local unified diff reader for the controller's narrowly scoped patches. Each hunk supplies old and new line coordinates. Additions and removals retain their signs, use semantic backgrounds and remain available in the raw patch. Syntax coloring uses text spans. Source, test, event and model text is always untrusted. Horizontal scrolling is confined to technical output.

Verified live evidence, review stage, engineer capability and the inspected change identity determine whether the UI offers approval. A separate confirmation records a rejection or approval with the engineer's optional comment. A distinct release request requires a matching recorded approval. The client rechecks the exact binding and local Mercury target before submitting. The server owns the final checks and may deny stale actions. Sending a request never constitutes evidence of activation.

Releases show local source revision, previous and candidate hashes, recorded activity, verification details, rollback and recovery outcomes. A useful release page links back to the approved change and sandbox test history. Recovery actions stay under controller policy.

## Verification

From apps/web run npm ci, npm run lint, npm run build and npm test. Playwright starts the production server on loopback. Install Chromium with npx playwright install chromium or choose an installed browser using PLAYWRIGHT_CHANNEL=msedge. The simulated run checks that approval is unavailable. A separate read-only browser fixture exercises the confirmation dialogs.

For the independent browser exercise see [the operator workflow](backend.md#browser-exercise). In development, inspect both themes, keyboard focus, narrow widths, a lost connection, incomplete evidence, an outdated decision and a failed investigation. Keep the timeline accessible on compact screens. Check mobile dialogs with long SHA-256 revisions and at increased browser zoom.

## Cliff Core and motion

[Core](../apps/web/app/core.tsx) draws four suspended sections in a fixed SVG view box. The edge, staggered cuts and inset contours stay readable as a flat image. The intake reserves room for the object before hydration. The smaller report version sits beside a visible state and plain-language outcome. It is hidden from assistive technology. Failed investigations include a textual alert. Simulation labels remain visible.

The server snapshot supplies the run state and last saved stage. During a running investigation, the default motion offsets individual cuts. Reproduction compresses them in sequence, diagnosis spreads them with longer pauses, and validation aligns their movement. Review allows a slow drift. Approval and verified activation settle once. A failed run loses saturation and stops. Release pages use the persisted release state. No elapsed-time rule advances a phase and no animation initiates a request.

CSS handles perspective through drawn facets and moves the groups with transforms. There is no WebGL context, per-frame React update or graphics download. A visibility observer pauses the layers outside the viewport. Reduced motion applies before hydration. Settings also lets operators keep Core still independently of their operating system. The local cliff.core preference affects only presentation.

Ordinary interactions use the shared easing curve and 140?280 ms transitions. Use short opacity changes for tabs and technical output, a vertical offset for receipts and confirmations, and horizontal entry for navigation. Reserve continuous movement for Core and explicit loading indicators. Keyboard focus uses an immediate outline. Keep diff scroll regions, the event follow switch and dialog focus independent of animation completion.

Browser checks live in [workspace.spec.ts](../apps/web/tests/workspace.spec.ts). The separate decision preview uses GET-only intercepted fixtures. It checks acknowledgement, dismissal, return focus and release outcomes without sending any decision or activation request. The [operator exercise](backend.md#browser-exercise) covers the real loopback controller.
