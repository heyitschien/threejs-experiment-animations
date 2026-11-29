# Invention Lab v1.0 — Canonical Baseline, Acceptance Record & Evidence Index

**Baseline Status:** **FROZEN BASELINE (`invention-lab-v1.0`) — MERGED & POST-MERGE VERIFIED**  
**Date:** 2026-11-28 (UTC 2026-11-29)  
**Repositories & Frozen Baseline Commits:**
- Control Plane: `heyitschien/agent-orchestration` — `main` @ `14f8a42e699f2bf540386e320509d5823accca63` (tag `invention-lab-v1.0`)
- Invention Lab: `heyitschien/threejs-experiment-animations` — integrated merge commit `bd9eaaf5c10129dc559bd556f9d567daa3a95eed` + this final acceptance record commit (tag `invention-lab-v1.0`)

This document is the canonical repository record for the **Invention Lab v1.0** frozen baseline. It consolidates the architecture, exact merged SHAs, pinned tool versions, actual post-merge validation outcomes, Living Window case study lineage, archival research dispositions, remaining A–F scientific investigations (deferred, not initiated), issue reconciliation, local/remote operating instructions, private static preview plan, and rollback procedures.

---

## 1. Architecture & Repository Map

```text
ChatGPT / Owner -> Private Mailbox Issue (agent-orchestration#38)
                        |
                        v
  Local Dispatcher (~/.local/bin/agent-dispatch, concurrency=1, 30s watcher)
    |-- Standing Policy Gate (STANDING_POLICY_V1, owner-managed, revocable)
    |-- Provider Adapters (cao_opencode_cli / codex_cli / antigravity_cli)
    |-- Isolated Disposable Git Worktrees (dispatch/<job_id>)
    +-- Control-Plane Validator Sandbox ((deny default) Seatbelt, read-only worktree)
                        |
                        v
  heyitschien/threejs-experiment-animations (Invention Lab v1.0)
    |-- OCTO Studio v1.0            (src/, qa/, dist/)                 [preserved untouched]
    |-- Living Window v0.2 Archive  (reference/invention-lab/living-window/v0.2/)
    |-- Session 0 / 0.1 & HNG-001   (experiments/invention-lab/session-0*, hng-001/)
    |-- LW-SHADE-001 (2-slat, 6p)   (experiments/invention-lab/lw-shade-001/)
    |-- LW-SHADE-002 (13-slat, 51p) (experiments/invention-lab/lw-shade-002/)
    +-- Case Study & Startup Docs   (docs/INVENTION-LAB-*.md)
```

### Pinned Tool & Runtime Versions (Verified)

| Layer | Tool / Runtime | Verified Version | Provenance & Policy Boundary |
| --- | --- | --- | --- |
| Test runtime (`agent-orchestration`) | Node.js (statically linked, nvm) | `v22.23.3` | Required for full `178/178` sequential suite (legacy `solo-run.test.js` Seatbelt blocks Homebrew `libllhttp`) |
| Lab / installed dispatcher runtime | Node.js (Homebrew or nvm) | `v26.13.0` / `v22.23.3` | Both run installed CLI & independent validators cleanly |
| Parametric CAD | Python / CadQuery / OCP | `3.12.12` / `2.8.0` / `7.9.3.1` | Isolated arm64 venv (`experiments/invention-lab/session-0.1/requirements-macos-arm64.lock`); validator executes `-I -B` outside worktree |
| Rendering / GLB | Blender (signed & notarized) | `4.4.0` | `Identifier=org.blenderfoundation.blender`, `TeamIdentifier=68UA947AUU`; job-local `BLENDER_USER_RESOURCES` |
| Web / Browser QA | Three.js / Vite / Playwright / Chromium | `^0.187.0` / `7.3.8` / `1.65.1` / `159.0.8154.6` | Pinned via `package-lock.json` SHA-256 `56d68607b6a15e182910103c8097d769b115bee666218264ff3f1a36474a4e47`; validator uses lockfile-verified read-only `AGENT_DISPATCH_TRUSTED_NODE_MODULES` |
| Provider CLIs / Control Plane | `codex-cli`, `agy`, `uv`, `gh`, `git`, AWS CAO | `0.166.0`, `1.5.19`, `0.6.9`, `2.89.0`, `2.54.0`, `v2.5.5` | Control-plane secrets stripped; no approval-bypass flags; `allow_codex_qa_network: false` by default |

---

## 2. Canonical Evidence Index & Exact Merged Commits

### A. `heyitschien/agent-orchestration`
- **Merged `main` (`invention-lab-v1.0`):** `14f8a42e699f2bf540386e320509d5823accca63` (prior stable rollback point: `42e443e262e94780a09c6672e77e5f51cc29a4db`; tag `dispatcher-v1.0.0` preserved)

| Artifact / PR | Branch → Base | Pinned PR HEAD / Merge SHA | Final Outcome |
| --- | --- | --- | --- |
| **PR #52** | `feat/independent-validator-and-provider-parity` → `main` | Head `b3811e5d9784d17abea5ca792207051e702808e1` / Merge `d04da40` | **MERGED (`--merge`, branch preserved):** Independent LW-SHADE-001 validator (`scripts/validators/validate-lw-shade-001.mjs`), install path (`scripts/install-stable-dispatch.sh`), trusted dependency provenance, scoped `allow_codex_qa_network` (default `false`), sanitized 4-cycle harness (`scripts/verify-lw-shade-001-cycles.mjs`). |
| **PR #42** | `docs/ahp-harness-research` → `main` | Head `8338f67b7aa54183152a1acf6aa73d9521e7a282` / Merge `14f8a42` | **MERGED DOCS-ONLY (no activation, branch preserved):** Retains `docs/cao-dispatch/AHP-AND-HARNESS-ENGINEERING-RESEARCH.md` and `AHP-HARNESS-BOUNDED-ADOPTION-PLAN.md` without activating AHP. |
| **PR #34** | `docs/capstone-v1-evaluation-and-freeze-20261020` → `main` | Head `5fce590c440733afc5c07bd2ca8c875c8a7926f5` | **ARCHIVED AS RESEARCH (closed unmerged):** Preserved immutably under tag `research/capstone-v1-20261020` and branch `docs/capstone-v1-evaluation-and-freeze-20261020`. |
| Historical proof branches | `dispatch/chatgpt-live-001..004` | Preserved in git history | Issue #37 synthetic pilot proof evidence; retained read-only. |

### B. `heyitschien/threejs-experiment-animations`
- **Merged `main` (pre-freeze integration commit):** `bd9eaaf5c10129dc559bd556f9d567daa3a95eed` (prior `main` `298dfb6d`, pre-release `octo-study-v1.0`, and all 10 orphan `evidence/*` branches preserved untouched)

| Artifact / PR | Branch → Base | Pinned PR HEAD / Merge SHA | Final Outcome |
| --- | --- | --- | --- |
| **PR #29** (Original Assets) | `assets/living-window-v02-originals` → `docs/invention-lab-proposal` | Head `e5fca7f4992eb1061c472bb572866ed0e59db6fd` / Merge `48ed809` | **MERGED #1 into PR #20 (branch preserved):** Original Living Window v0.2 archive (`reference/invention-lab/living-window/v0.2/`). **20/20 `SHA256SUMS` verified** (`12.08 MiB`, max file `2.95 MiB`). |
| **PR #25** (`LW-SHADE-001`) | `dispatch/lw-shade-001-codex-live-002` → `docs/invention-lab-proposal` | Head `19d34b236501c0b1c54730a0ab90df3524f63bbb` / Merge `db8ad7b` | **MERGED #2 into PR #20 (branch preserved):** Canonical 2-slat synchronized mechanism (6 parts), `docs/INVENTION-LAB-AGENT-STARTUP.md`, `step.parts` catalog intake record (procedural M3 washer fallback). |
| **PR #28** (`LW-SHADE-002` + Case Study) | `dispatch/lw-shade-002-antigravity-full-window-001` → `docs/invention-lab-proposal` | Head `68414c849c8d52f5b5d408c57c9ca6bd41ea5fc5` (engineering `aea32848`) / Merge `03bade2` | **MERGED #3 into PR #20 (branch preserved):** Full-size 13-slat Living Window (51 parts, completed mounting interface, regenerated CAD/Blender/browser evidence) plus [INVENTION-LAB-LW-SHADE-002-CASE-STUDY.md](INVENTION-LAB-LW-SHADE-002-CASE-STUDY.md). |
| **PR #20** (Foundation) | `docs/invention-lab-proposal` → `main` | Integrated tip `03bade2` / Merge `bd9eaaf` | **MERGED into `main` (branch preserved):** Preserves full ancestry of #20 + #29 + #25 + #28 (`HNG-001` already merged via `8be3666`); OCTO `src/`/`qa/`/`package.json` baseline preserved. |
| **PR #26** (OpenCode Beam Run) | `dispatch/lw-shade-001-beam-live-003` → `docs/invention-lab-proposal` | Head `49a9d39068a20ce82a9716d75ae240f6431a334d` | **ARCHIVED AS RESEARCH (closed unmerged):** Preserved immutably under tag `research/lw-shade-001-beam-live-003` and branch `dispatch/lw-shade-001-beam-live-003`. |

---

## 3. Independent Validation Receipts

### A. Control Plane & Independent Validator (PR #52 @ `b3811e5d9784d17abea5ca792207051e702808e1`)
- **Full sequential test suite (`node --test --test-concurrency=1 tests/*.test.js`, Node `v22.23.3`):** `178/178 PASS`, `0 fail`, `0 skipped`.
- **Confined runtime & validator unit suite (`tests/dispatch-confined-runtime.test.js`):** `9/9 PASS`.
- **Installed-dispatcher 4-cycle harness (`scripts/verify-lw-shade-001-cycles.mjs`, real `(deny default)` macOS Seatbelt, zero live notifications, isolated ephemeral `HOME`):**

| Cycle | Expected / Observed | Sandboxed | Independent Proof |
| --- | --- | --- | --- |
| 1. Positive (`7a0efbf7` → `19d34b23`) | `PASSED` / `PASSED` | `true` | 6/6 checks pass; **36/36** changed files verified in `file_hashes`; 195/195 STEP pairs `0.00000 mm³`; 3/3 XCAF poses `0.00000 mm` / `0.00000°`; pure-Node GLB-vs-STEP max delta `0.0016 mm`; trusted Vite + Playwright `/lw-shade-001/` `0` errors. |
| 2. Negative STEP + Regenerated Hashes | `FAILED` / `FAILED` | `true` | `1.1 mm` washer replacement with regenerated `manifest.json`/`cad.json`/`blender.json` hashes: `manifest_and_provenance_integrity: PASS`, caught independently by `step_component_geometry_and_collisions: FAIL` (`vol 33.486 mm³` outside `[14.5, 16]`, bounds delta `0.6000 mm > 0.05 mm`), `step_pose_assemblies_and_kinematics: FAIL`, and `glb_step_correspondence: FAIL`. |
| 3. Negative GLB + Regenerated Hashes | `FAILED` / `FAILED` | `true` | Valid STEP + `+2.5 mm` coupler shift in `shade.glb` with regenerated hashes: `manifest_and_provenance_integrity: PASS`, both STEP checks `PASS`, caught strictly by pure-Node `glb_step_correspondence: FAIL` (`2.502 mm > 0.5 mm`). |
| 4. Candidate Dependency-Poisoning Isolation | `PASSED` / `PASSED` | `true` | Hostile worktree-root `cadquery.py`, hostile `viewer/vite.config.js`, and poisoned `worktree/node_modules/{three,vite}` all ignored; 6/6 checks pass (`38/38` file hashes). |

### B. Post-Merge Verification on Merged `main` (`bd9eaaf5c10129dc559bd556f9d567daa3a95eed` & `14f8a42e699f2bf540386e320509d5823accca63`)
Executed directly against the actual merged `origin/main` commits on both repositories:
- **`heyitschien/agent-orchestration` `main` (`14f8a42e`):** `node --test --test-concurrency=1 tests/*.test.js` (Node `v22.23.3`) → **`178/178 PASS`, `0 fail`, `0 skipped`** (`156.1s`).
- **`heyitschien/threejs-experiment-animations` `main` (`bd9eaaf5`):**
  - **OCTO + HNG-001 (`npm run check`):** **`20/20 PASS`** (`tests/hngEditedGeometry.test.js` + all OCTO tests) + OCTO Vite build (`dist/`: `900 KB`).
  - **PR #29 Original Assets (`reference/invention-lab/living-window/v0.2/`):** **`20/20 SHA256SUMS OK`** (`12.08 MiB`, max file `2.95 MiB`).
  - **LW-SHADE-001:** `npm run lw-shade:unit` **`3/3 PASS`**; `npm run lw-shade:build` (`3.15 MB` preview package, max file `1.36 MB`); `browser.mjs` desktop & mobile-emulation Playwright QA **PASS** (`0` browser errors, `/lw-shade-001/` subpath verified, `3/3` negative controls passed).
  - **LW-SHADE-002:** `npm run lw-shade-002:unit` **`3/3 PASS`**; `npm run lw-shade-002:build` (`14.42 MB` preview package, max file `3.39 MB`); `browser.mjs` desktop & mobile-emulation Playwright QA **PASS** (`51` components, all 13 slats + coupler/handle synchronized, explode/reassemble, mount inspection, presets, shadows, `/lw-shade-002/` subpath verified, `0` browser errors, `5/5` negative controls passed); `12/12` `manifest.json` SHA-256s verified; `51/51` valid STEP solids across all 3 poses; `51/51` unique GLB meshes; living case study `docs/INVENTION-LAB-LW-SHADE-002-CASE-STUDY.md` present.

### C. Remaining A–F Scientific Investigations (Documented Only — Deferred, Not Initiated)
Invention Lab v1.0 freezes the verified digital foundation and kinematic assembly lineage (Phases A–D: pinned CAD/Blender/Three.js environment `session-0`/`0.1`, single hinge `HNG-001`, 2-slat coupon `LW-SHADE-001`, original Living Window v0.2 asset archive, and full-size 13-slat `LW-SHADE-002` + case study). The following investigations from Issue #19 / ADR-001 remain **explicitly deferred** and are **not initiated** under this freeze:
- **Phase E — Complex & Comparative Assemblies (Deferred):** Leaf-to-Light biomimetic panel variants A (straight slats), B (leaf-venation branching), and C (bamboo-rhythm spacing); multi-mechanism coupled assemblies (e.g., ventilation damper + shading); and optional isolated Text-to-CAD / OCP 8 comparative trial.
- **Phase F — Physics & Domain Simulation (Deferred):** Daylight/solar transmittance, airflow/CFD ventilation, thermal heat-transfer, wind/structural FEA, and continuous swept collision analysis — each requiring a dedicated pinned domain solver, explicit material/boundary conditions, analytical benchmark, and convergence study under separate future approval.
- **Physical Fabrication & Real-World Certification (Excluded):** Outside digital-only Invention Lab v1.0 scope.

---

## 4. Operating Instructions (Local Preview & Remote Dispatch)

### Local Interactive Previews (From Integrated `main`)
```bash
# OCTO Studio v1.0
npm run dev                      # or: npm run build && npm run preview

# OCTO + HNG-001 automated regression check
npm run check

# LW-SHADE-001 (2-slat reference coupon)
npm run lw-shade:unit
npm run lw-shade:build
node -e "import('./experiments/invention-lab/lw-shade-001/browser.mjs').then(async ({ serve }) => { const s = await serve('experiments/invention-lab/lw-shade-001/dist'); console.log('LW-SHADE-001:', s.url); })"

# LW-SHADE-002 (13-slat full Living Window)
npm run lw-shade-002:unit
npm run lw-shade-002:build
npm run lw-shade-002:serve
```

### Remote Dispatch & Offline Harness Verification (`agent-orchestration`)
```bash
# Live dispatcher health & watcher inspection (from any directory)
~/.local/bin/agent-dispatch doctor
~/.local/bin/agent-dispatch status

# Full sequential regression suite (statically linked nvm Node v22.23.3)
node --test --test-concurrency=1 tests/*.test.js

# Reproducible 4-cycle installed-dispatcher LW-SHADE-001 harness (offline, zero live alerts)
node scripts/verify-lw-shade-001-cycles.mjs \
  --threejs-repo /path/to/threejs-experiment-animations \
  --cadquery-python /path/to/.venv-invention-lab/bin/python \
  --source-node-modules /path/to/lockfile-verified/node_modules
```

---

## 5. Dedicated Private Cloudflare Preview Plan (Zero New Frameworks)

Existing static Three.js Vite builds already use relative asset paths (`base: "./"`) and verified subpath routing, with every single file far below Cloudflare Pages' `25 MiB` per-file ceiling:

| Preview Route | Source Build | Total Size | Largest File |
| --- | --- | --- | --- |
| `/octo/` (or `/`) | `dist/` (`npm run build`) | `0.90 MB` | `index-*.js` (`0.66 MB`) |
| `/lw-shade-001/` | `experiments/invention-lab/lw-shade-001/dist/` (`npm run lw-shade:build`) | `4.0 MB` | `assets/hero.png` (`1.36 MB`) |
| `/lw-shade-002/` | `experiments/invention-lab/lw-shade-002/dist/` (`npm run lw-shade-002:build`) | `14.4 MB` (`17 MB` on disk) | `assets/shade_full.glb` (`3.39 MB`) |

**Rollout Gate (Only After Owner Approval):**
1. Assemble one static directory (`preview-site/`) containing a minimal static `index.html` linking to `./octo/`, `./lw-shade-001/`, and `./lw-shade-002/`, plus `_headers` setting `X-Robots-Tag: noindex, nofollow`.
2. Create one dedicated Cloudflare Pages project (`invention-lab-preview`) and enable **Cloudflare Access (Zero Trust)** on both production and `*.pages.dev` preview URLs restricted to the owner's email allowlist **before** uploading assets.
3. Deploy static output only after Access protection is verified active (`HTTP 302` to Cloudflare Access login when unauthenticated).

---

## 6. Approved Closeout Sequence, Issue Reconciliation, Tags & Rollback

### Exact Merge & Archival Order (Preserve Full Ancestry)
1. **`heyitschien/agent-orchestration`:**
   - Merge **PR #52** (`b3811e5d9784d17abea5ca792207051e702808e1`) → `main` (merge commit).
   - Merge **PR #42** (`8338f67b7aa54183152a1acf6aa73d9521e7a282`) → `main` (docs-only research retention; zero activation).
   - Tag `research/capstone-v1-20261020` at `5fce590c440733afc5c07bd2ca8c875c8a7926f5` and close **PR #34** unmerged (preserving branch).
   - Tag **`invention-lab-v1.0`** on `agent-orchestration` `main`.
2. **`heyitschien/threejs-experiment-animations`:**
   - Merge **PR #29** (`e5fca7f4992eb1061c472bb572866ed0e59db6fd`) → `docs/invention-lab-proposal` (`--no-ff` / GitHub merge commit).
   - Merge **PR #25** (`19d34b236501c0b1c54730a0ab90df3524f63bbb`) → `docs/invention-lab-proposal` (merge commit).
   - Retarget **PR #28** base to `docs/invention-lab-proposal` and merge **PR #28** (`68414c849c8d52f5b5d408c57c9ca6bd41ea5fc5`) → `docs/invention-lab-proposal` (merge commit).
   - Mark **PR #20** Ready and merge `docs/invention-lab-proposal` → `main` (merge commit, preserving complete PR lineage).
   - Tag `research/lw-shade-001-beam-live-003` at `49a9d39068a20ce82a9716d75ae240f6431a334d` and close **PR #26** unmerged (preserving branch).
   - Tag **`invention-lab-v1.0`** on `threejs-experiment-animations` `main` (preserving `octo-study-v1.0` pre-release and all 10 `evidence/*` branches).

### Issue Reconciliation Table
- **`heyitschien/agent-orchestration` (23 open issues reconciled):**
  - **Kept open permanently:** `#38` (Central Private Mailbox Queue).
  - **Closed as completed:** `#46, #44, #39, #37, #35, #24, #22, #20, #3, #2`.
  - **Closed as superseded:** `#7, #5, #4, #1`.
  - **Closed as deferred / archived research (linking `research/capstone-v1-20261020`):** `#33, #32, #31, #30, #29, #28, #27, #26`.
- **`heyitschien/threejs-experiment-animations` (11 open issues reconciled):**
  - **Kept open permanently:** `#21` (Living record: Invention Lab project instructions — updated with `invention-lab-v1.0` pointers).
  - **Closed as completed:** `#27` (`LW-SHADE-002`), `#24` (`LW-SHADE-001`), `#11, #9, #7, #5, #3, #1` (OCTO Stages 1–6).
  - **Closed with remaining scope explicitly deferred (not initiated):** `#19` (Phases A–D completed; Phases E–F scientific investigations deferred and documented in Section 3C), `#22` (Session 0.2 research & `HNG-001` completed; optional Text-to-CAD / AgentCAD / complex Phase E/F trials deferred).

### Post-Merge Stable Dispatcher Activation (Owner-Triggered Only)
```bash
# 1. Verify IDLE, pause policy, stop live watcher cleanly
~/.local/bin/agent-dispatch status
~/.local/bin/agent-dispatch policy pause
~/.local/bin/agent-dispatch stop

# 2. Fast-forward reviewed main and install stable copy (including validators/)
git -C ~/agent-orchestration checkout main
git -C ~/agent-orchestration pull --ff-only origin main
~/agent-orchestration/scripts/install-stable-dispatch.sh ~/agent-orchestration

# 3. Verify health, resume standing policy, restart 30s continuous watcher
~/.local/bin/agent-dispatch doctor
~/.local/bin/agent-dispatch policy resume
# Restart foreground 30s mailbox listener (`cd /tmp && exec ~/.local/bin/agent-dispatch watch --interval 30`)
# Optional explicit owner opt-in later: register `lw-shade-verify-v1` in config.json + standing-policy.json (keep allow_codex_qa_network: false by default)
```

### Rollback & Recovery Procedures
```bash
# Emergency halt / crash recovery (zero auto-retry)
~/.local/bin/agent-dispatch policy pause
~/.local/bin/agent-dispatch stop
~/.local/bin/agent-dispatch recover

# Rollback installed dispatcher to pre-PR-#52 stable main (42e443e2) or dispatcher-v1.0.0
git -C ~/agent-orchestration checkout 42e443e262e94780a09c6672e77e5f51cc29a4db   # or: dispatcher-v1.0.0
~/agent-orchestration/scripts/install-stable-dispatch.sh ~/agent-orchestration
~/.local/bin/agent-dispatch doctor
```

---

## 7. Honest Remaining Limitations
- **Codex CLI network granularity:** Codex's `sandbox_workspace_write.network_access=true` enables general network access (not loopback-only); `allow_codex_qa_network` remains `false` by default and must only be opted into explicitly on non-sensitive QA repos.
- **Browser QA runtime:** Zero candidate JS/Python runs in Node/Python during independent validation, while Playwright Chromium executes the compiled static viewer bundle inside `(deny default)` Seatbelt (zero external network, Keychain denied).
- **`LW-SHADE-002` control-plane validator:** `LW-SHADE-002` is verified via `spec.test.mjs`, `verify.mjs`, `browser.mjs`, and independent STEP/GLB/manifest checks, but does not yet have a dedicated `validate-lw-shade-002.mjs` script in `agent-orchestration`.
- **Legacy test runtime:** Full `agent-orchestration` regression testing (`178/178`) requires statically linked Node (`v22.23.3`) because legacy `solo-run.test.js` Seatbelt rules deny Homebrew Node's `libllhttp` dylib.
- **Digital kinematic scope only:** Both Living Window assemblies validate sampled digital poses (`0..60°` at `5°`) only; no physical prototype, structural/FEA, thermal, or airflow validation is claimed.
