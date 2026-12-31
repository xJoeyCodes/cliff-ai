import Link from "next/link";
import {
  ArrowUpRight,
  ArrowUp,
  ArrowRight,
  CornerDownLeft,
  Inbox,
  MessagesSquare,
} from "lucide-react";
import { ThemeButton } from "./workspace";
import { Demo, Watch, Landscape } from "./entry";
import { Walkthrough } from "./walkthrough";
import "./landing.css";
import "./split.css";
import { CliffCore } from "./core";
export const metadata = {
  title: "Meet Cliff | The autonomous product engineer",
  description:
    "Explore a Mercury checkout investigation in Cliff, from a support conversation to an engineer-reviewed patch.",
};
function Brand() {
  return (
    <a className="word" href="#top" aria-label="Cliff home">
      cliff<span>.</span>
    </a>
  );
}
export default function Entry() {
  return (
    <div id="top" className="landing">
      <header>
        <Brand />
        <nav aria-label="Product">
          <a href="#how">How it works</a>
          <a href="#engineers">For engineers</a>
        </nav>
        <ThemeButton />
        <Demo />
      </header>
      <main>
        <section className="opening">
          <Landscape />
          <div className="strata" aria-hidden="true">
            <div className="strataDrawing">
              <i />
              <i />
              <i />
              <i />
              <CliffCore />
            </div>
          </div>
          <h1>
            Meet Cliff, the autonomous product engineer for modern software
            teams<span>.</span>
          </h1>
          <p>
            A customer tells you checkout is broken. Cliff reproduces the bug in
            an isolated copy of your app, proposes a fix and shows your
            engineers what changed. Your team decides what ships.
          </p>
          <div className="actions">
            <Demo />
            <Watch />
          </div>
        </section>
        <div aria-hidden="true" className="h-[clamp(44px,6.5vw,104px)]" />
        <Walkthrough />
        <section className="spread">
          <div>
            <small>For customers</small>
            <h2>Tell the team once.</h2>
            <p>
              Report a bug, ask a question or suggest a feature. Talk directly
              to Mercury engineering and follow updates in the same thread. The
              team decides which ideas to investigate.
            </p>
            <Link prefetch={false} href="/mercury">
              Open customer portal <ArrowUpRight />
            </Link>
          </div>
          <article>
            <b>
              <MessagesSquare /> Mercury support <small>Example</small>
            </b>
            <p>
              My saved address has a postal code, but checkout says it is
              missing.
            </p>
            <strong>Mercury engineering</strong>
            <p>
              Thanks for confirming you selected Studio. We reproduced the error
              and sent a change for review.
            </p>
            <div className="mockInput">
              Reply to Mercury engineering... <CornerDownLeft />
            </div>
          </article>
        </section>
        <section className="spread" id="engineers">
          <div>
            <small>For engineers</small>
            <h2>See why the change works.</h2>
            <p>
              Follow what Cliff tried, what it observed and how it tested the
              change. Revise the draft in the sandbox editor and request fresh
              checks.
            </p>
            <Link prefetch={false} href="/inbox">
              Open engineering inbox <ArrowUpRight />
            </Link>
          </div>
          <article>
            <b>
              <Inbox /> Inbox <ArrowRight /> Investigation{" "}
              <small>Example</small>
            </b>
            <p>Saved address rejected at checkout</p>
            <strong>Evidence / Studio address</strong>
            <pre>
              postalCode: &quot;2000&quot;{"\n"}POST /checkout/studio → 422
            </pre>
            <strong>shop.py / Validation key</strong>
            <pre>Saved postalCode{"\n"}Read postal_code, then postalCode</pre>
          </article>
        </section>
        <section className="trust">
          <h2>You decide what ships.</h2>
          <ol>
            {[
              "Isolated investigation",
              "Validated revision",
              "Engineer approval",
              "Controlled release",
            ].map((s, i) => (
              <li key={s}>
                {i > 0 && <ArrowRight />}
                {s}
              </li>
            ))}
          </ol>
          <p>
            This local prototype runs Mercury in a disposable Docker environment
            designed for controlled demo code. Hostile repositories need
            stronger isolation. Sandbox checks cover a candidate revision. An
            authorized engineer approves that revision, then separately
            initiates release. Cliff checks the running store again after
            release.
          </p>
        </section>
        <section className="close">
          <h2>Try Cliff from both sides.</h2>
          <p>
            Open the two workspaces in separate tabs. Send a request from
            Mercury, then find it in the engineering inbox and reply.
          </p>
          <div className="actions">
            <Link
              prefetch={false}
              className="solid"
              target="_blank"
              rel="noopener"
              href="/mercury"
            >
              Open customer portal
            </Link>
            <Link
              prefetch={false}
              className="outlined"
              target="_blank"
              rel="noopener"
              href="/inbox"
            >
              Open engineering inbox
            </Link>
          </div>
        </section>
      </main>
      <footer>
        <Brand />
        <Link prefetch={false} href="/shop">
          Mercury storefront
        </Link>
        <a href="#top">
          Back to top <ArrowUp />
        </a>
      </footer>
    </div>
  );
}
