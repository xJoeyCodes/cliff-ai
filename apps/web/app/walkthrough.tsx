"use client";
import { useState, useEffect, useRef } from "react";
import { CliffCore } from "./core";
import {
  CodeXml,
  MessagesSquare,
  ScanLine,
  ListChecks,
  ArrowRight,
  ArrowLeft,
  Pause,
  Play,
  RotateCcw,
  FileCode2,
  Folder,
  Check,
  Box,
} from "lucide-react";
const scenes = [
  [
    "Customer report",
    MessagesSquare,
    "A customer can see the postal code. Checkout cannot read it.",
  ],
  [
    "Reproduce",
    ScanLine,
    "Cliff tests the same address in a disposable copy while the store stays live.",
  ],
  [
    "Inspect the repair",
    CodeXml,
    "The Studio address stores postalCode. Checkout only reads postal_code.",
  ],
  [
    "Engineer review",
    ListChecks,
    "An engineer checks the evidence and the exact change before approval.",
  ],
] as const;
const original = 'if not address.get("postal_code", "").isdigit():';
const proposed =
  'if not address.get("postal_code", address.get("postalCode", "")).isdigit():';
function Editor({ stage, pending }: { stage: number; pending: boolean }) {
  const changed = stage === 3 || (stage === 2 && pending);
  return (
    <div className="source">
      <b>
        <FileCode2 />
        shop.py <span>Read only</span>
      </b>
      <pre tabIndex={0} aria-label="Checkout source">
        <code>
          <span>
            88 <em>@app.post</em>(
            <i>&quot;/checkout/&#123;destination&#125;&quot;</i>)
          </span>
          <span>
            89 <em>def</em> checkout(destination: str):
          </span>
          <span> ...</span>
          <span>93 address = next((a for a in addresses</span>
          <span> if a[&quot;id&quot;] == destination), &#123;&#125;)</span>
          <span className={changed ? "deleted" : "marked"}>
            94 {changed ? "-" : " "} {original}
          </span>
          {changed && <span className="inserted">94 + {proposed}</span>}
          <span>
            95 logging.warning(<i>&quot;Delivery validation failed&quot;</i>)
          </span>
          <span>
            96 <em>raise</em> HTTPException(422,{" "}
            <i>&quot;Enter a valid postal code&quot;</i>)
          </span>
        </code>
      </pre>
    </div>
  );
}
function Stage({ step, stop }: { step: number; stop: () => void }) {
  const [draft, setDraft] = useState(true),
    [file, setFile] = useState("shop.py");
  if (!step)
    return (
      <>
        <div className="chat">
          <b>
            <MessagesSquare />
            Ticket conversation
          </b>
          <strong>
            Sam Rivera <span>Customer</span>
          </strong>
          <p>
            Checkout says my postal code is missing. It is already saved in my
            address, and I can see it on the checkout page.
          </p>
          <strong>
            Alex Chen <span>Mercury engineering</span>
          </strong>
          <p>Did you select a saved address or type a new one?</p>
          <strong>Sam Rivera</strong>
          <p>I selected Studio. I expected my order to go through.</p>
        </div>
        <Editor stage={step} pending={false} />
      </>
    );
  if (step === 1)
    return (
      <>
        <div className="layers">
          <div>Live Mercury</div>
          <div>
            <b>
              <Box />
              Isolated copy
            </b>
            <strong>Mercury checkout</strong>
            <p>Field notebook · 1</p>
            <p>
              <Check /> Studio / Saved address → 2000
            </p>
            <p className="bad">Enter a valid postal code</p>
          </div>
        </div>
        <div className="activity">
          <b>Investigation activity</b>
          <p>Start isolated Mercury</p>
          <p>Add a Field notebook to the bag</p>
          <p>Select Studio and check out</p>
          <pre>
            POST /checkout/studio{"\n"}Expected success (200) · Received 422
          </pre>
          <strong className="bad">Regression failed / Saved address</strong>
        </div>
      </>
    );
  if (step === 2)
    return (
      <>
        <div className="tree">
          <b>
            <Folder /> Mercury
          </b>
          <div>
            <FileCode2 />
            shop.py
          </div>
          <select
            aria-label="Sandbox file"
            value={file}
            onChange={(e) => {
              stop();
              setFile(e.target.value);
            }}
          >
            <option>shop.py</option>
            <option>shop.py / Saved addresses</option>
          </select>
          <p>
            Keep Depot&rsquo;s existing field and accept Studio&rsquo;s spelling
            as a fallback.
          </p>
          <p>
            Engineers can edit a draft in Cliff and request fresh validation.
          </p>
        </div>
        <div className="min-w-0">
          <div className="toggle">
            {["Original", "Proposed"].map((x, i) => (
              <button
                key={x}
                aria-pressed={draft === !!i}
                onClick={() => {
                  stop();
                  setDraft(!!i);
                  setFile("shop.py");
                }}
              >
                {x}
              </button>
            ))}
          </div>
          {file === "shop.py" ? (
            <Editor stage={step} pending={draft} />
          ) : (
            <pre>
              21 Studio / postalCode: &quot;2000&quot;{"\n"}22 Depot ·
              postal_code: &quot;8001&quot;
            </pre>
          )}
        </div>
      </>
    );
  return (
    <>
      <div className="activity">
        <b>Illustrative results</b>
        <p>Studio checkout</p>
        <div>
          <span className="bad">Before → 422</span> &rarr;{" "}
          <span className="good">After → 200</span>
        </div>
        <p>Depot checkout / Passed</p>
        <p>Risk / Check other saved address formats.</p>
        <strong>Awaiting engineer review</strong>
      </div>
      <div className="min-w-0">
        <Editor stage={step} pending />
        <p>
          Edits require new validation and approval. Only the validated revision
          can ship. Release requires a separate authorized action and live
          checks.
        </p>
      </div>
    </>
  );
}
export function Walkthrough() {
  const [step, setStep] = useState(0),
    [playing, play] = useState(false),
    [visible, show] = useState(false);
  const ref = useRef<HTMLElement>(null);
  function start() {
    setStep(0);
    play(true);
  }
  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => show(entry.isIntersecting),
      { threshold: 0.15 },
    );
    observer.observe(ref.current!);
    window.addEventListener("cliff-watch", start);
    return () => {
      observer.disconnect();
      window.removeEventListener("cliff-watch", start);
    };
  }, []);
  useEffect(() => {
    if (!playing || !visible) return;
    const t = setTimeout(() => {
      if (step === 2) play(false);
      setStep(step + 1);
    }, 8000);
    return () => clearTimeout(t);
  }, [playing, visible, step]);
  function select(n: number) {
    play(false);
    setStep(n);
  }
  return (
    <section
      id="how"
      ref={ref}
      aria-label="Example investigation"
      data-visible={visible}
    >
      <div className="tourbar">
        {scenes.map(([label, Icon], i) => (
          <button
            key={label}
            aria-pressed={step === i}
            onClick={() => select(i)}
          >
            <Icon />
            {label}
          </button>
        ))}
      </div>
      <div
        className="frame"
        onPointerMove={(e) => {
          if (
            e.pointerType !== "mouse" ||
            step !== 1 ||
            e.target !== e.currentTarget
          )
            return;
          const r = e.currentTarget.getBoundingClientRect();
          e.currentTarget.style.setProperty(
            "--turn",
            ((e.clientX - r.left) / r.width - 0.5) * 4 + "deg",
          );
        }}
        onPointerLeave={(e) => e.currentTarget.style.removeProperty("--turn")}
      >
        <div className="window">
          <CliffCore />
          <b>
            Mercury <span>/</span> Saved address rejected at checkout
          </b>
          <small>Example investigation</small>
        </div>
        <div className="panes" key={step}>
          <Stage step={step} stop={() => play(false)} />
        </div>
      </div>
      <div className="caption">
        <div aria-live="polite">
          <h2>A checkout bug, step by step.</h2>
          <p>{scenes[step][2]}</p>
        </div>
        <div>
          <button
            aria-label="Previous"
            disabled={!step}
            onClick={() => select(step - 1)}
          >
            <ArrowLeft />
          </button>
          <button onClick={() => (step === 3 ? start() : play(!playing))}>
            {step === 3 ? <RotateCcw /> : playing ? <Pause /> : <Play />}
            {step === 3 ? "Replay" : playing ? "Pause" : "Play"}
          </button>
          <button
            aria-label="Next"
            disabled={step === 3}
            onClick={() => select(step + 1)}
          >
            <ArrowRight />
          </button>
        </div>
      </div>
    </section>
  );
}
