# Cliff workspace

Cliff is a local engineering desk. The ticket intake gives a reporter one clear action. An investigation gives an engineer the original report, a proposed explanation and the observations needed to challenge it. Keep model proposals, simulation labels and controller results distinguishable in both themes.

## Identity

Use the lowercase wordmark **cliff.** with tight tracking and a blue full stop. The ticket page contains a static line drawing of a ridge with a copper sun. The 39 elevation traces in [ridge.tsx](../apps/web/app/ridge.tsx) share a deterministic shape between server rendering and hydration. They use the active accent and fade into the canvas. The artwork is decorative, has no accessible name and carries no status. Keep reports free of decorative illustrations.

[Stone intake, desktop](previews/stone.png) · [Obsidian intake, phone](previews/obsidian-small.png) · [Simulated review, desktop](previews/inspection.png) · [Simulated review, phone](previews/review-v2-small.png)

The review captures use a synthetic record intercepted in a Playwright test. The browser labels it as simulated. The application only renders records obtained from the API.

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
- CSS transitions and Motion use approximately 160ms with cubic-bezier(0.2, 0.7, 0.2, 1). Respect reduced motion. Keep the artwork stationary. A save receipt, retry action and restored focus communicate outcomes independently of movement.
- The theme survives refresh. The bearer token lives in the client session in memory. On sign-out the TanStack Query cache is cleared. Use a trusted local browser, synthetic data and the operator API guidance in [backend.md](backend.md).

## Screen behavior

The root route sends a description to the ticket API. The optional reproduction template is editable. Failed requests preserve the draft. A successful reply supplies the receipt ID. Inbox and ticket details use server records. Investigations and Reviews derive their queues from the ticket history endpoint. The list filter searches the current page. To bound requests the queue resolves ten ticket histories per page. Refresh uses TanStack Query invalidation, with timed refetching for selected records. This phase does not consume the SSE endpoints.

Use Overview for ticket text, proposed cause and repair, Evidence for tool observations, and Tests for suite output. Keep large diffs and raw tool data behind explicit disclosure. Show verification separately from proposed changes. Review controls inspect the exact diff and binding. The operator API handles decisions and release requests. Releases show recorded history. Settings contains appearance and access controls. The UI treats all ticket and model text as data.

## Check the design

In apps/web run npm ci, npm run lint, npm run build and npm test. Playwright starts the production server on 127.0.0.1:3000. Install Chromium with npx playwright install chromium or set PLAYWRIGHT_CHANNEL=msedge to use Edge. The tests intercept requests only in isolated browser contexts. Check both themes, narrow layouts, keyboard navigation, sign-out, the template, failure recovery and overflow with long IDs. Inspect the diff, evidence and tests before adding any future decision UI.