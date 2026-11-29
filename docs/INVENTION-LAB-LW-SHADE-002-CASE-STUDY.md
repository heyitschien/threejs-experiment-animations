# Living Window — from curiosity to a mechanically reviewed digital invention

**Invention Lab living case study · LW-SHADE-001 / LW-SHADE-002 · 2026-11-28**

Status: **corrected digital kinematic candidate, pending independent review of the correction and integrated-baseline acceptance.** This record is an evolving educational and engineering case study, not a fabrication specification, release approval or new work order.

## Executive summary

Can human curiosity, an engineering brief and AI-operated open-source scientific instruments produce a tangible invention that another agent can reproduce, challenge and improve?

The Living Window investigates adjustable exterior shading with thirteen slats moved by one manual mechanical linkage. The product is deliberately simple; the agent-operated engineering workflow is the experiment. No motor, sensor, AI controller or autonomous physical window is demonstrated. The wider original concept includes ventilation and climate-responsive aspirations, but this study isolates shading kinematics.

The investigation progressed from a two-slat coupon to a full-size CAD-derived interactive window. A remotely dispatched Antigravity run produced the initial full assembly, Codex independently reproduced and challenged it, and Codex then contributed corrections to the same implementation lineage. The most instructive finding was a missing mounting interface: a visually plausible assembly and collision-free motion did not establish how its supports would attach to the frame.

## Research questions and design intent

- Can a simple parallelogram linkage synchronize thirteen slats without thirteen actuators?
- Can a parameterized CAD source remain authoritative through STEP assemblies, Blender renders and an interactive browser?
- Can a second agent reproduce the geometry and detect omissions rather than merely agree with the builder?
- Can a human learn from the result by operating, inspecting and disassembling it digitally?

Reference envelope: 1200 × 1500 × 100 mm frame, 13 slats at 80 mm pitch, manual one-degree-of-freedom motion from 0° to 60°. The full design reconciled the original 1030 mm slat length to 1076 mm with 60 mm chord and 4 mm thickness. This is a metric concept envelope, not a universal stock window size. The experiment README records manufacturer-sizing reconnaissance and distinguishes rough opening, frame and glazing dimensions. Alternative 900 × 1200 mm (9 slats) and 1400 × 1660 mm (15 slats) CAD configurations were tested at three reference poses, not across every possible dimension.

## The four-layer method in practice

| Layer | Instrument / activity | Result and boundary |
| --- | --- | --- |
| Imagination | Human curiosity, design brief, nature-inspired climate-responsive concept | Original Living Window v0.2 and a bounded shading hypothesis |
| CAD / geometry | CadQuery 2.8.0, OCP 7.9.3.1, named STEP assemblies | Parametric solids, dimensions, joint and mounting interfaces |
| Simulation / analysis | Analytic linkage kinematics, sampled B-rep intersection and clearance checks | Digital rigid-body geometry evidence; no dynamic loads, thermal or airflow simulation |
| Interaction & validation | Blender 4.4.0, GLB, Three.js 0.187.0, Playwright 1.65.1, independent agent review | Orbit, synchronized angle, explode/reassemble, part inspection, illustrative shadows and browser checks |

One authoritative design. Multiple scientific representations. Traceable evidence. The CAD-to-browser mapping is [X, Z, -Y]/1000 (CAD mm to GLB m). Geometry, appearance and physical claims must remain distinct.

## Experiment chronology and immutable references

| Stage | Artifact / evidence | Status |
| --- | --- | --- |
| Original concept | [Living Window v0.2 reference](../reference/invention-lab/living-window/v0.2/) and [asset archive PR #29](https://github.com/heyitschien/threejs-experiment-animations/pull/29) | Concept and original assets; archive integration subject to review |
| Mechanical coupon | [Issue #24](https://github.com/heyitschien/threejs-experiment-animations/issues/24), [PR #25 exact candidate](https://github.com/heyitschien/threejs-experiment-animations/tree/19d34b236501c0b1c54730a0ab90df3524f63bbb/experiments/invention-lab/lw-shade-001) | Corrected two-slat foundation; alternative [PR #26](https://github.com/heyitschien/threejs-experiment-animations/pull/26) retained as comparison, not equivalent evidence |
| Full-size assignment | [Issue #27](https://github.com/heyitschien/threejs-experiment-animations/issues/27) | Human-approved design intent, tools, constraints and acceptance criteria |
| Antigravity build | [Original full-size revision d889028c](https://github.com/heyitschien/threejs-experiment-animations/tree/d889028c6fa19816a445eabeadcf04c91510f42e/experiments/invention-lab/lw-shade-002) | Remote dispatch reported completion in approximately 18 minutes; dispatcher status NOT_VALIDATED. Builder evidence is not independent acceptance. |
| Codex independent review | Review of exact d889028c, reported 2026-11-28 | Fresh same-workstation reproduction of 39 solids, identical GLB hash and pixel-identical Blender renders; four actionable findings |
| Codex contribution | [Corrected revision aea32848](https://github.com/heyitschien/threejs-experiment-animations/tree/aea328483bbf27650eb98884f4e1e483520fd55e/experiments/invention-lab/lw-shade-002), [revision comparison](https://github.com/heyitschien/threejs-experiment-animations/compare/d889028c6fa19816a445eabeadcf04c91510f42e...aea328483bbf27650eb98884f4e1e483520fd55e) | Four corrections implemented on existing draft [PR #28](https://github.com/heyitschien/threejs-experiment-animations/pull/28); fresh independent review of this revision pending |
| Human exploration | Owner opened original and corrected local interactive viewers and inspected the window and exploded assembly | Local visual access observed; not formal engineering acceptance |

### What the engineering assignment delegated

The coordinator specified reference geometry, a previous accepted-as-starting-point coupon, a manual mechanism, approved tools, a complete interactive experience, fresh measurable evidence and explicit non-claims. The agent could choose implementation details, research sizing, reconcile dimensions, write CAD/export/viewer code and run tests. No new dependencies, web deployment, fabrication, purchases or infrastructure redesign were authorized. The full assignment remains in Issue #27.

## The missing-screw discovery

The original support flanges had holes, but the window frame had no corresponding bores or fasteners. The independent reviewer reported zero frame/support volumetric engagement and a representative bolt intersecting the undrilled solid frame by 141.37 mm³. The probe was a diagnostic, not a physical load test.

The correction adds twelve named screw envelopes (six per jamb), coaxial flange holes and blind jamb bores. The corrected committed CAD receipt records 12 mm nominal shank engagement, 2 mm tip clearance and flush head seating at each mounting site. The screws are simplified envelopes; actual threads, preload and pull-out strength are not modeled. A new negative geometry control inserts a screw into an undrilled jamb and records interference.

**Lesson:** zero unintended overlap is necessary for many assemblies but does not prove that they are connected, retained, adequately supported or structurally sound. A useful acceptance contract must test the intended interfaces as well as the absence of collisions.

## Four findings and responses

| Finding on original revision | Corrected response | Remaining boundary |
| --- | --- | --- |
| P1: incomplete frame/support attachment | Twelve inspectable screw envelopes and matching holes/bores; measured mounting geometry | No thread/contact mechanics or strength validation |
| P1: false verification badge accepts a same-ID PASS receipt with false metrics | Build pins manifest SHA-256; runtime verifies manifest, spec, geometry receipt and GLB bytes and rejects malformed/inconsistent evidence before enabling inspection | Bundle integrity assumes a trusted viewer build; hashes do not establish scientific truth |
| P2: some clearance values were literal constants | Posed B-rep-derived cylinder clearances and directional margins, endpoint stop distances and mounting dimensions; undersized but collision-free bore rejected | Discrete poses, not continuous swept clearance or manufacturing tolerances |
| P3: exploded assembly cropped from linkage close-up | Auto-fit from mesh bounds and restore the prior camera on reassembly | Human usability feedback and real-device testing can refine the experience |

## Evidence comparison

| Metric | Original Antigravity revision | Corrected Codex revision |
| --- | ---: | ---: |
| Named CAD solids | 39 | 51 |
| Named mounting screw envelopes | 0 | 12 |
| Sampled main-configuration angles | 13 | 13 |
| Enumerated component pair checks | 9,633 | 13,539 |
| Actual B-rep intersection evaluations | 939 | 963 |
| Maximum sampled unintended overlap | 0.0 mm³ | 0.0 mm³ |
| Reference STEP/GLB poses | 0°, 25°, 60° | 0°, 25°, 60° |
| Desktop / mobile-emulation QA | Passed | Passed |
| Unexpected browser errors (reported) | 0 | 0 |

Pair enumeration and expensive B-rep evaluations are distinct counts; broad-phase filtering avoids unnecessary evaluations. Corrected report: 26 unit tests and both builds passed; seven artifact-verifier and five browser negative cases passed. Those are contributor-reported test executions, with committed browser and negative-test receipts available below. The earlier independent review applies to d889028c, not the new revision.

Corrected measured radial clearance: shaft/support and pin/coupler 0.20 mm each; pin/washer 0.10 mm. Moving plate axial gaps 0.50 mm each. Minimum sampled directional slat/frame depth margin 17.94 mm. At 60° the slats retain 26 mm clear vertical gap; they are not a blackout system.

## Visual evidence and reproduction

Original: [hero browser view](https://github.com/heyitschien/threejs-experiment-animations/blob/d889028c6fa19816a445eabeadcf04c91510f42e/experiments/invention-lab/lw-shade-002/evidence/desktop-hero.png) · [exploded browser view](https://github.com/heyitschien/threejs-experiment-animations/blob/d889028c6fa19816a445eabeadcf04c91510f42e/experiments/invention-lab/lw-shade-002/evidence/desktop-exploded.png).

Corrected: [hero](https://github.com/heyitschien/threejs-experiment-animations/blob/aea328483bbf27650eb98884f4e1e483520fd55e/experiments/invention-lab/lw-shade-002/evidence/desktop-hero.png) · [linkage close-up](https://github.com/heyitschien/threejs-experiment-animations/blob/aea328483bbf27650eb98884f4e1e483520fd55e/experiments/invention-lab/lw-shade-002/evidence/desktop-closeup.png) · [exploded assembly](https://github.com/heyitschien/threejs-experiment-animations/blob/aea328483bbf27650eb98884f4e1e483520fd55e/experiments/invention-lab/lw-shade-002/evidence/desktop-exploded.png) · [dimensioned drawing](https://github.com/heyitschien/threejs-experiment-animations/blob/aea328483bbf27650eb98884f4e1e483520fd55e/experiments/invention-lab/lw-shade-002/public/assets/drawing.svg).

Machine-readable evidence at corrected revision: [CAD](https://github.com/heyitschien/threejs-experiment-animations/blob/aea328483bbf27650eb98884f4e1e483520fd55e/experiments/invention-lab/lw-shade-002/public/assets/cad.json) · [browser](https://github.com/heyitschien/threejs-experiment-animations/blob/aea328483bbf27650eb98884f4e1e483520fd55e/experiments/invention-lab/lw-shade-002/evidence/browser.json) · [negative tests](https://github.com/heyitschien/threejs-experiment-animations/blob/aea328483bbf27650eb98884f4e1e483520fd55e/experiments/invention-lab/lw-shade-002/evidence/negative.json) · [manifest](https://github.com/heyitschien/threejs-experiment-animations/blob/aea328483bbf27650eb98884f4e1e483520fd55e/experiments/invention-lab/lw-shade-002/public/assets/manifest.json).

From the repository root at the relevant reviewed revision, with existing dependencies:

```sh
npm run lw-shade-002:build && npm run lw-shade-002:serve
```

Default URL: http://127.0.0.1:4177/; another free port can be used. See [experiment README](../experiments/invention-lab/lw-shade-002/README.md) for the pinned full CAD-to-viewer reproduction steps. No remote preview deployment is claimed.

## What we learned about AI implementation

- A well-scoped engineering brief with intent, tools, limits and acceptance criteria can delegate meaningful cross-tool work without prescribing each operation.
- Reviewers can become contributors on the same branch lineage. Once they edit, a fresh independent reviewer should check their corrections; role names are not a substitute for separation of evidence.
- Reuse existing scientific instruments and source formats rather than recreate them. The interface is an educational instrument, not the engineering authority.
- Negative tests expose meaningful distinctions: valid hashes versus valid geometry, no overlap versus correct clearance, and attractive visual output versus a complete assembly.
- The remote completion receipt is execution evidence, not acceptance. One successful remote run is not long-term reliability data, nor do these observations establish productivity savings.
- Preserve both successful revisions and the findings that motivated changes. A failed assumption is useful curriculum.

## Open questions and baseline handoff

Before final baseline acceptance: independently reproduce the corrected model, verify mounting and clearance oracles and negative cases, review artifact trust boundaries, reconcile stacked PRs and preserve original evidence. The shared dispatcher validator work currently targets the two-slat pilot; it must not be described as automated independent validation of the full window. Keep future physics work and private remote preview separate from this closeout.

Unvalidated: physical fit, thread geometry, pull-out strength, friction, actuation effort, wind, deflection, fatigue, tolerance stackup, continuous collisions, thermal/daylighting performance, airflow, weatherproofing, egress and manufacturing. The shadow plane is illustrative and mobile QA is emulated. No physical fabrication planned.

Potential future curiosity: how do slat angle, solar altitude and orientation change direct light transmission? A controlled geometric comparison could be the next investigation after baseline freeze, followed by appropriate optical or thermal instruments only as needed.

## Living case-study protocol

For each later invention, record the question, design intent, agent assignment, exact revision, instruments, evidence, failed assumptions, contributor/reviewer roles, correction, human interaction, limitations and the next question. Append dated updates with immutable evidence references rather than rewrite the original outcome. Keep private operational details and personal information out of this record.

The inventions become our curriculum. The pipeline becomes our laboratory. Curiosity becomes our teacher.
