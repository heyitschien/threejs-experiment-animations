# LW-SHADE-002 — Full-Size Living Window Synchronized Shade

Isolated digital engineering experiment for Issue #27, stacked from corrected PR #25 baseline `19d34b236501c0b1c54730a0ab90df3524f63bbb`. Preserves OCTO, HNG-001, and `lw-shade-001` intact.

## Quick Local Launch (Interactive Three.js Preview)

From the repository root (static viewer builds from tracked CAD-derived `public/assets/`):

```sh
npm run lw-shade-002:build && npm run lw-shade-002:serve
```

Open **`http://127.0.0.1:4177/`** in a desktop or mobile browser.

If `experiments/invention-lab/lw-shade-002/dist/` is already built locally, launch directly with:

```sh
npm run lw-shade-002:serve
```

## Full Reproducible CAD → Blender → Viewer → QA Pipeline

Using only the owner-approved pinned environment and a fresh output directory:

```sh
source "$HOME/.config/invention-lab/env"
export LAB_NODE LAB_NPM CADQUERY_PYTHON BLENDER_BIN
"$LAB_NODE" experiments/invention-lab/session-0.1/lab.mjs doctor
npm run check
npm run lw-shade:unit
npm run lw-shade-002:unit
run="invention-lab-runs/lw-shade-002-$(date -u +%Y%m%dT%H%M%SZ)"
"$LAB_NODE" experiments/invention-lab/lw-shade-002/lab.mjs run --out "$run"
"$LAB_NODE" experiments/invention-lab/lw-shade-002/lab.mjs verify --out "$run"
```

## Baseline Audit (`lw-shade-001` PR #25) and Fixes in `lw-shade-002`

`experiments/invention-lab/lw-shade-001/` is preserved unmodified (`npm run lw-shade:unit` passes 3/3). Key gaps identified in the two-slat pilot and addressed for the full window:

1. **Dual-sided bearing support**: `lw-shade-001` cantilevered slats from a single right-side plate. `lw-shade-002` uses a fixed-floating dual-rail arrangement with three two-screw flanges per jamb. Twelve named Ø6 mm screw envelopes pass through Ø6.4 mm flange holes into coaxial Ø6.1 mm blind jamb bores. The heads seat flush, with 12 mm nominal shank engagement and 2 mm tip clearance. Threads, preload, and pull-out resistance are outside this model.
2. **Mechanical travel hard stops & manual control**: Added physical `shade.stop_000` (0.20 mm nominal clearance at 0°) and `shade.stop_060` (0.20 mm nominal clearance at 60°), verified via B-rep overtravel collision negative controls at −2° and 62°, plus coupler-mounted `shade.manual_handle`.
3. **Honest endpoint labeling**: Preserved the `0°–60°` (`-theta` about `+X`) convention while replacing misleading `closed`/`open` names with exact clear vertical gaps (`0° Flat: 76.0 mm`, `25° Nominal: 51.0 mm`, `60° Steep: 26.0 mm` — not opaque).
4. **True meter GLB vertices & posed transform verification**: Applied STL scale in Blender so glTF vertices are in meters (`scale = [1,1,1]`) and verified all 51 Three.js posed world matrices against STEPCAF signed matrices across 0°, 25°, and 60° (`<= 0.05 mm`).
5. **Interactive inspection**: Added full window/glazing/vent context, five camera presets, part selection, projected callouts, and an illustrative shadow plane. Explode frames the complete assembly from measured mesh bounds and Reassemble restores the previous camera.
6. **Viewer evidence**: The Vite build embeds the expected manifest SHA-256. The viewer checks the served manifest and the exact bytes of the specification, geometry receipt, and GLB before enabling inspection. The viewer requires a secure browser context, including loopback HTTP. The manifest pin provides bundle consistency and assumes the viewer build itself is trusted.

## Dimensional Reconciliation (vs. Living Window v0.2)

- **Frame envelope**: `1200 × 1500 × 100 mm` (`X ∈ [0, 1200]`, `Y ∈ [-50, +50]` with `+Y` indoors, `Z ∈ [0, 1500]`), preserving v0.2 60 mm jambs/sill/head, 120 mm upper/lower vent bands + canopies (no vent redesign), 40 mm cross rails, and `1080 × 1060 × 24 mm` (6/12/6) glazing envelope.
- **Reconciled slat span (`1076 mm` vs. v0.2 `1030 mm`)**: Anchoring `4.0 mm` support rails onto the 60 mm jambs (`X ∈ [56, 60]` and `[1140, 1144]`) avoids encroaching on the 1080 mm glazing width. With `2.0 mm` axial endplay per side, slats span `X ∈ [62, 1138]` (`1076 × 60 × 4 mm`).
- **Reconciled vertical centering (`Z = 270..1230 mm` vs. v0.2 `260..1220 mm`)**: Centering the 13 slats at 80 mm pitch around glazing midpoint `Z = 750 mm` gives symmetric 23 mm swept clearance at 60° and clean room for both hard stops and top/bottom jamb brackets.
- **Right axial stack (`X` mm)**: slat end `1138.0` → gap `2.0` → right support `[1140.0, 1144.0]` → gap `1.0` → crank `[1145.0, 1148.0]` → gap `0.5` → coupler `[1148.5, 1151.5]` → gap `0.5` → original procedural M3 washer (`ID 3.2 × OD 7.0 × 0.5 mm`, no catalog bytes) `[1152.0, 1152.5]` → retainer `[1152.5, 1154.0]`; manual handle `[1151.5, 1169.5]` at `Z = 550 mm` stays `30.5 mm` inside the `1200 mm` frame edge.
- **Measured clearances**: The CAD receipt records analytic cylinder clearances (including center offsets), axial gaps, and directional depth margins from each posed B-rep. It also records nearest solid distances at the two stop endpoints and mounting dimensions at all twelve screw sites. A collision-free undersized bore is a negative test for the required clearance. The nominal radial shaft and pin clearance is 0.20 mm, washer clearance 0.10 mm, and the two moving-plate axial gaps 0.50 mm. The 13-pose sampled slat-to-frame depth margin is about 17.94 mm, and the crank/coupler margin is 23.00 mm.

## Representative Manufacturer Sizing Benchmarks

The `1200 × 1500 mm` Living Window v0.2 envelope is a metric concept reference, **not** a claim of universal standard window sizing. Representative manufacturers distinguish **Rough Opening (RO)**, **Unit / Frame Size (UD/FS)**, and **Visible Glass / Daylight Opening (DLO)**:

| Manufacturer / Series | Rough Opening (RO) | Unit / Frame Size | Visible Glass / DLO | Reference |
|---|---|---|---|---|
| **Andersen 400 Series** (Casement / Picture) | `UD + 1/2"` (`+13 mm`) min. W & H | Outside frame-to-frame (excl. fins); 4×5 ft class ≈ `1200 × 1505 mm` | `UD − ~5.81"` (`148 mm`) W, `−4.43–4.85"` (`113–123 mm`) H | [andersenwindows.com](https://www.andersenwindows.com/for-professionals/documents/sizing/) |
| **Pella 250 (Vinyl) & Impervia (Fiberglass)** | `FS + 1/2"` (`+13 mm`, `1/4"` shim/side) | Frame Size in `1/8"` steps; e.g. `36×48"` (`914 × 1219 mm`) | `FS − 3.5–4.0"` (Impervia) or `−4.5–5.0"` (250 Vinyl) | [pella.com](https://www.pella.com/professionals/architectural-design-manual/) |
| **Marvin Elevate** (Direct Glaze / Picture) | `FS + 1/2"` to `1"` (distinct from Masonry Opening) | Edge-to-edge frame; e.g. `3-0 × 5-0` (`914 × 1524 mm`) | Approx. `FS − 5.5"` (`140 mm`) for picture; wider for Direct Glaze | [marvin.com](https://www.marvin.com/professionals/architectural-detail-manual) |

Applying standard `13 mm` rough-opening shim clearance to the `1200 × 1500 mm` unit implies an approximate rough opening of `1213 × 1513 mm` (subject to flashing/panning details); actual visible glass inside the `1080 × 1060 mm` IGU envelope would be reduced further by glazing stops/bite.

## Configurable Range & Verified Alternative Parameter Sets

`cad.py` (`derive_params`) supports frame widths `600–1600 mm` and heights `860–2000 mm` (preserving 60 mm jambs/head/sill, 120 mm vent bands, 40 mm rails, 80 mm pitch, 60 mm chord, 20 mm crank):

- **`ref_1200x1500`** (default): `1200 × 1500 mm` frame, `1080 × 1060 mm` glazing, **13 slats** (`1076 mm`), `51` CAD parts.
- **`compact_900x1200`** (verified in CAD at 0°/25°/60°, `0.0 mm³` overlap): `900 × 1200 mm` frame, `780 × 760 mm` glazing, **9 slats** (`776 mm`).
- **`wide_1400x1660`** (verified in CAD at 0°/25°/60°, `0.0 mm³` overlap): `1400 × 1660 mm` frame, `1280 × 1220 mm` glazing, **15 slats** (`1276 mm`).
- **Rejected invalid inputs**: width `< 600 mm` (`300 mm`), height `< 860 mm` (`500 mm`), pitch `< 70 mm` (`50 mm`), crank `>= pitch/2` (`45 mm`), angles outside `[0°, 60°]` (`-1°, 61°, 90°`).

## Artifacts & Evidence Paths

- **Authoritative CAD & Spec**: `spec.json`, `cad.py`, `blender.py`, `verify.mjs`, `lab.mjs`, `browser.mjs`, `spec.test.mjs`, `serve.mjs`
- **Public Review Assets** (`public/assets/`): `shade_full.glb`, `drawing.svg`, `hero.png`, `closeup.png`, `exploded.png`, `pose_000.step`, `nominal_025.step`, `pose_060.step`, `cad.json`, `blender.json`, `geometry.json`, `manifest.json`
- **Browser QA Evidence** (`evidence/`): `desktop-hero.png`, `desktop-closeup.png`, `desktop-exploded.png`, `desktop-interior.png`, `desktop.png`, `mobile-emulation.png`, `browser.json`, `negative.json`

## Assumptions, Limitations & Non-Claims

- Conceptual digital kinematic model only — **not** an installable building product.
- Sampled B-rep intersection checks across 13 poses (`0°..60°` at `5°` spacing) are discrete samples, not continuous swept collision proof.
- Slat shafts, cranks, pins, and retainers are fused into each `shade.slat_rotor_##` rigid body for kinematic simplicity; real fabrication requires separate fasteners, bearings/bushings, corrosion protection, and tolerance stackup analysis.
- Exploded mode is inspection-only; interior shadow plane is an illustrative geometric demonstration, **not** solar, daylighting, or thermal/SHGC energy analysis.
- Mobile QA uses Playwright Chromium emulation, not a physical phone.
- No claims of structural stiffness (1076 mm × 4 mm slat deflection), wind loads, durability, thermal performance, air/water tightness, egress compliance, or manufacturability.
