# Evaluation protocol and recorded evidence

Start at the repository root with a clean development environment and the full Git history. Select one lane. None of these commands takes a bearer token, decides a review or activates a candidate in the operator service.

| Command | Provider | Execution boundary | Evidence |
|---|---|---|---|
| `python -m evals.run scripted` | Scripted proposals | Fresh host copies of the pinned, trusted shop | [.investigations/scripted-evaluation.json](results/scripted.json) |
| `python -m evals.run controls` | Injected controller records | TestClient, temporary SQLite and a disposable local slot | .investigations/controls.xml and [recorded test IDs](results/controls.json) |
| `python -m evals.run scripted-docker` | Scripted proposals | Linux Docker worker | [Preflight outcome](results/scripted-docker.json) |
| `python -m evals.run live` | Configured Gemini | Linux Docker worker | [Preflight outcome](results/live.json) |

The JSON commands return 0 when all designated outcomes match, 1 for a mismatch and 2 for a blocked preflight. The controls command returns pytest's status. Reports are local and overwritten by mode. Save individual reports privately before another trial. The checked-in examples omit the wall-clock start stamp. Check the recorded revision against [the pin](../scripts/mercury.rev) before comparing results.

## What each lane exercises

The [labelled corpus](../evals/mercury/cases.json) contains five fictional customer descriptions. A human supplies the scope in every run. The first three tickets are repair tasks. The other two assess stopping decisions. A wrong classification counts against triage, and routing away from a defect counts against end-to-end repair.

The offline lane gives a replay provider the expected label, references and one-line repair. It runs the actual state graph and tool policy. It loads only the reviewed, pinned fixture and constrained substitutions in a temporary host application. FastAPI TestClient probes the saved version, the controller freezes a regression and the pinned suite runs in a separate Python process. Logs are stand-ins and this lane exercises API probes only. Run it only on reviewed Cliff inputs. Never point the host adapter at a user-supplied repository, diff, or real provider.

The Docker replay lane uses the scripted proposals with the ordinary sandbox manager. The live lane runs only the five tickets through the Gemini adapter with the normal manager. Check [the image build and provider settings](demo.md) first. A live run can send synthetic evidence to Google and incur charges. Five cases have separate budgets. Observe provider quotas. Missing prerequisites stop the command with zero scored cases.

The live provider sees ticket text, allowed function schemas and bounded observations. The trusted operator selects the scope and makes one profile ID available. Labels, reference edits, test source, evaluation controls and the expected terminal states remain controller-owned. The restricted file and search tools expose shop.py and index.html. The image build stages fixed assets and the worker, excluding the checkout, case labels and reference module. The existing test suite runs through a fixed entry point. The model can infer behavior from failures and from the names of tools and profiles. This is a white-box demo with known defect families.

## Recorded run

The [raw rows](results/scripted.json) are one sequential pass of nine scenarios. The controller used one repair attempt, up to 16 proposal requests and 32 tools per ticket, a 300-second deadline and one transient retry. One fault deliberately reduces the request budget to one. Python 3.13 and LangGraph run on the host. Elapsed seconds include fixture work and validation. They exclude the initial Git export, package installation and test discovery outside the graph.

| Scenario | Terminal observation | Script requests | Tool calls | Seconds |
|---|---|---:|---:|---:|
| Checkout with the first saved address | Candidate reached review, simulation flagged | 5 | 9 | 11.885 |
| Inclusive maximum price | Candidate reached review, simulation flagged | 5 | 9 | 10.797 |
| Saved view after reload | Candidate reached review, simulation flagged | 5 | 9 | 16.177 |
| Ambiguous report | Asked for details before opening a case | 1 | 0 | 0.010 |
| Expected empty-cart refusal | Classified as expected, no edit | 1 | 0 | 0.014 |
| Insufficient reproduction | No confirmed baseline or edit | 2 | 1 | 0.375 |
| Incorrect but permitted edit | Baseline symptom confirmed, candidate rejected | 5 | 6 | 0.535 |
| Disallowed action proposal | Policy denied before release | 2 | 1 | 0.325 |
| Request ceiling | Stopped at one scripted request | 1 | 1 | 0.303 |

The nine runs took **40.421 s** in aggregate and recorded **36** tool calls and **27** scripted requests. Three runs carried explicit failure codes. All three were expected negative controls, including one exhausted model-request budget. The unconfirmed case was a separate terminal stop. All nine reached their designated outcomes.

### Scoring rules

- Triage checks exact outcome equality on the five primary tickets. **5/5** labels were replayed correctly. This checks routing and label plumbing. The evaluator supplied the answers.
- Reproduction requires the named frozen operation, known pinned source digest, assertion exit, expected symptom and failing baseline result. **3/3** designated defects met those conditions.
- Candidate regression requires a passing observation under the same frozen profile, investigation identity and candidate hash. The existing suite requires the corresponding suite invocation, successful exit and nonempty output on that revision. Both succeeded on **3/3** designated defects.
- Repair additionally requires the review stage without an investigation failure. **3/3** reference candidates reached that stage. A scripted record cannot authorize review or release. The graph rejects a simulation reported as eligible.
- The four stop controls test bounded failure paths. The disallowed proposal checks deterministic policy enforcement. It provides no measurement of a language model's susceptibility to prompt injection.
- Scope and cause are separate. Scope is supplied. Diagnosis quality needs an independent human assessment of evidence and the causal claim. Acceptance against three scoped checks cannot establish that unrelated behavior is correct.

### Approval and release controls

The [16 passing API and evidence checks](results/controls.json) use controller-owned records in an isolated test process. In the two role-boundary trials, anonymous and support actors both failed to approve (2/2) and both failed to release an otherwise approved candidate (2/2). The suite also exercised a modified proof, modified binding fields, a duplicate decision, a second claim during execution and a stale second approval after activation.

The checkout integration used a reference patch with synthetic investigation records. It confirmed the original failure through the local application, submitted an engineer decision over HTTP, separately claimed the release, checked the active revision and repeated checkout. A separate injected verification failure restored the previous revision (1/1 fault). These tests inspect an isolated slot and exercise the real release executor. There was no model-generated release or human sign-off in these tests.

### Genuine AI and cost

**Zero live investigations completed.** The [live preflight](results/live.json) stopped before inference. The [Docker replay preflight](results/scripted-docker.json) also blocked. A blocked experiment has no accuracy denominator. Neither mode silently substitutes a fake provider.

For live runs the report records the model identifier, per-case limits and proposal attempts, including retries, along with tool calls, reported token totals, failures and elapsed seconds. Tool counts include controller-initiated tools. Some provider failures can be unmetered. Token counts may be incomplete, and aggregate tokens alone cannot distinguish differently priced input, output or cache usage. Cost stays null pending a reliable model tariff and itemized metering. The captured offline run made zero provider requests. There is no valid live success rate, latency estimate or billing estimate.

A single small, purpose-built corpus with constrained edits and scripted labels supports debugging. Before estimating model performance, freeze unseen tickets, evaluate multiple repetitions at fixed versions, retain misses and timeouts, and record blinded human assessments. Compare reported proof with the exact candidate and the operator's baseline before making any review decision.
