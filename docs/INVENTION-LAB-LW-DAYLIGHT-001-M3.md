# LW-DAYLIGHT-001 — Living Room Daylight Laboratory (M3.1 + M3.2 Report)

Date: 2026-11-30  
Scope: Issues **#40** (M3.1 scene contract) and **#41** (initial M3.2 numerical experiment), preparing **#42** (M3.3 Three.js architectural viewer)  
Base revision: verified PR #50 (`e221454f2c85be6a2022b11acd9d77fe23329d74`), preserving frozen `invention-lab-v1.0` (`b1a2d6c79b5a74db34a0f0212d9888db55037448`)  
Direct-beam reference: pinned PR #49 (`48cbffd2ccf4bb0334643ac872d817f9c63eb152`, `results.csv` SHA-256 `110b15ba7203d65de43a769f9cac17bde847d9bdd30421a775d4b5870529fc91`)

---

## 1. Scene Contract & Explicit Modeling Assumptions

| Parameter | Frozen M3 Reference Value | Basis / Status |
|---|---|---|
| Room interior volume | `4.0 m` width (`X ∈ [-2.0, +2.0]`) × `5.0 m` depth (`Y ∈ [0.0, +5.0]`, `+Y` indoors) × `2.7 m` height (`Z ∈ [0.0, +2.7]`) | Honeybee `Room.from_box`, bare room (no furnishings in physics) |
| Window assembly | Actual frozen 51-solid CAD `LW-SHADE-002` (`pose_000.step`, `nominal_025.step`, `pose_060.step`, `shade_full.glb`) | Authoritative 13 slats (`60 × 4 mm`, `80 mm` pitch, `-theta` about `+X`); all 6 SHA-256 hashes verified |
| Window mounting | Centered on south wall (`Y = 0`), frame bottom `Z = 0.60 m`, frame top `Z = 2.10 m`, glazing opening `1.08 × 1.06 m` (`X ∈ [-0.54, +0.54], Z ∈ [0.82, 1.88]`) | Transform `[X_cad*0.001 - 0.60, Y_cad*0.001, Z_cad*0.001 + 0.60]`; Three.js mapping `[X, Z, -Y]` |
| Glazing optics | Single Honeybee `Aperture` with `Glass.from_single_transmittance(..., 0.70)` (Radiance transmissivity `0.762842`) | **Modeling assumption** (not measured BSDF); 3 CAD glazing solids excluded to prevent double-counting |
| Surface reflectances | Ceiling `0.80`, Walls `0.50`, Floor `0.20`, Frame/vents/hardware `0.20`, Slats `0.50`, Exterior ground `0.20` (neutral matte `Plastic`, `spec=0, rough=0`) | **Preliminary modeling assumptions**, not measured product finishes |
| Workplane sensor grid | `Z = 0.80 m`, `0.25 m` wall inset, `0.25 m` square pitch → `15 × 19 = 285` upward (`+Z`) sensors | Exported in both optical `[X, Y, Z]` and Three.js `[X, Z, -Y]` coordinates |
| Solar reference & sky | **Los Angeles, CA** (`34.0522° N, 118.2437° W`, explicit `UTC-8 PST`, `north_angle = 0°`), Ladybug `Sunpath` → Honeybee `CIE(altitude, azimuth, sky_type=0)` | Verified **single `source sun` primitive** (`0.00002°–0.00003°` match to Ladybug; zero double-counting) |

---

## 2. Gate 1 — M1 Direct-Beam Cross-Check on Exact CAD Aperture

Before interpreting room results, direct-only Radiance (`-ab 0`, glass omitted, `71 × 71 = 5,041` sensors on outer glazing plane `Y = -0.012 m`, due South `alpha = 45.0°, gamma = 0.0°`) was compared directly against pinned PR #49 (`48cbffd2`) VTK ray-tracing results (tolerance `<= 1.0 pp`):

| Window State | Radiance Passing | M1 Pinned Passing | Radiance Blocked | M1 Pinned Blocked | Abs Diff | Gate (`<= 1.0 pp`) |
|---|---:|---:|---:|---:|---:|---|
| `slats_removed` | `95.77%` | `96.37%` | `4.23%` | `3.63%` | `0.59 pp` | **PASS** |
| `pose_000` (`0°`) | `23.94%` | `24.59%` | `76.06%` | `75.41%` | `0.64 pp` | **PASS** |
| `nominal_025` (`25°`) | `57.75%` | `57.80%` | `42.25%` | `42.20%` | `0.06 pp` | **PASS** |
| `pose_060` (`60°`) | `64.79%` | `65.58%` | `35.21%` | `34.42%` | `0.80 pp` | **PASS** |

*Result:* Two completely independent ray-tracing solvers (OCCT/VTK vs. LBNL Radiance 6.0.3) agree to `0.06–0.80 pp` across all four CAD window states, confirming exact geometry fidelity, unit scaling, and `-theta` slat orientation.

---

## 3. Sampling, Bounce & Convergence Engineering Audit

Initial testing with a low-bounce ambient-cache profile (`-ab 2 -ad 1024 -as 256 -ar 128 -aa 0.15 -lw 1e-3`) **failed** our predeclared `< 5%` convergence gate against `-ab 4 -ad 4096 -as 1024 -aa 0.08 -lw 2e-4`:
- Median workplane illuminance jumped by **`+28.3%` to `+31.3%`** (`157.2 → 228.8 lux` at `nominal_025`), proving that `-ab 2` truncates real room inter-reflections off the `0.80` ceiling and `0.50` walls in a `5 m`-deep room.
- Additionally, tight ambient caching (`-aa 0.08 -ar 256`) created excessive cache records on the `26,944` CAD triangles (`105–150 s` per pose at `-ab 4`, timing out at `-ab 6`).

Switching to **unbiased multi-core Radiance Monte Carlo path tracing (`-aa 0 -n 8`)** with proper Russian-roulette weight cutoff (`-lw <= 1/(ad*10)`) resolved both issues cleanly:
- **Production `standard` profile:** `-I+ -h -n 8 -ab 7 -ad 8192 -aa 0 -lw 5e-6 -dc 1 -dt 0 -dj 0` (~`5.2 s` per pose)
- **Verification `refined` profile:** `-I+ -h -n 8 -ab 8 -ad 16384 -aa 0 -lw 2e-6 -dc 1 -dt 0 -dj 0` (~`10.2 s` per pose)
- **Standard repeatability (2 clean runs, `la_equinox_noon_pst` / `nominal_025`):** **`0.0816%`** mean delta.

| Convergence Case | `standard` Mean | `refined` Mean | Mean Delta | `standard` Median | `refined` Median | Median Delta | Per-Sensor Median Delta (`>= 10 lux`) | Gate (`< 5%`) |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| Equinox / `slats_removed` | `1,762.8 lux` | `1,767.0 lux` | `0.24%` | `273.0 lux` | `280.5 lux` | `2.68%` | `1.92%` | **PASS** |
| Equinox / `nominal_025` | `1,020.5 lux` | `1,026.9 lux` | `0.62%` | `235.4 lux` | `240.4 lux` | `2.05%` | `2.66%` | **PASS** |
| Winter / `nominal_025` | `2,775.0 lux` | `2,776.8 lux` | `0.07%` | `298.4 lux` | `299.0 lux` | `0.21%` | `1.78%` | **PASS** |

---

## 4. Actual Los Angeles Living Room Daylight Results (`285` Sensors, `Z = 0.80 m`)

### Case A — Los Angeles Vernal Equinox Noon (`Mar 21, 12:00 PST`)
- **Ladybug Sun:** `alt = 56.5119°`, `az = 180.0165°` (`gensky` single-sun agreement `0.000021°`)
- **Exterior reference:** Horizontal global `71,100 lux` (direct `62,512 lux`); South vertical global `55,250 lux` (direct `41,357 lux`)

| Window State | Direct-Only Mean (`-ab 0`) | Total Converged Mean (`-ab 7`) | Diffuse + Reflected Mean | Total Median | Total Max | Sensors `>= 300 lux` | Total Mean vs. Baseline |
|---|---:|---:|---:|---:|---:|---:|---:|
| `slats_removed` | `1,366.2 lux` | `1,762.8 lux` | `396.6 lux` | `273.0 lux` | `41,896.4 lux` | `119 / 285` | `100.0%` |
| `pose_000` (`0°`) | `0.0 lux` | `291.1 lux` | `291.1 lux` | `205.8 lux` | `1,865.6 lux` | `70 / 285` | `16.5%` |
| `nominal_025` (`25°`) | `683.1 lux` | `1,020.5 lux` | `337.4 lux` | `235.4 lux` | `40,720.1 lux` | `88 / 285` | `57.9%` |
| `pose_060` (`60°`) | `1,366.2 lux` | `1,592.3 lux` | `226.1 lux` | `147.2 lux` | `41,019.4 lux` | `38 / 285` | `90.3%` |

### Case B — Los Angeles Winter Solstice Noon (`Dec 21, 12:00 PST`)
- **Ladybug Sun:** `alt = 32.5011°`, `az = 182.3580°` (`gensky` single-sun agreement `0.000031°`)
- **Exterior reference:** Horizontal global `43,706 lux` (direct `36,236 lux`); South vertical global `70,049 lux` (direct `56,828 lux`)

| Window State | Direct-Only Mean (`-ab 0`) | Total Converged Mean (`-ab 7`) | Diffuse + Reflected Mean | Total Median | Total Max | Sensors `>= 300 lux` | Total Mean vs. Baseline |
|---|---:|---:|---:|---:|---:|---:|---:|
| `slats_removed` | `2,348.9 lux` | `2,866.4 lux` | `517.5 lux` | `356.3 lux` | `27,769.9 lux` | `200 / 285` | `100.0%` |
| `pose_000` (`0°`) | `0.0 lux` | `382.1 lux` | `382.1 lux` | `276.3 lux` | `1,923.7 lux` | `120 / 285` | `13.3%` |
| `nominal_025` (`25°`) | `2,348.9 lux` | `2,775.0 lux` | `426.1 lux` | `298.4 lux` | `27,072.3 lux` | `140 / 285` | `96.8%` |
| `pose_060` (`60°`) | `0.0 lux` | `275.7 lux` | `275.7 lux` | `176.9 lux` | `2,002.3 lux` | `55 / 285` | `9.6%` |

### Key Physical Observations
1. **Directional selectivity of `-theta` CAD slats:** Because the Living Window slats rotate `-theta` about `+X` (indoor edge drops as `theta` increases), **`0°` horizontal slats** block direct solar beam incidence on the workplane at both Equinox (`56.5°`) and Winter (`32.5°`) noon (`0.0 lux` direct) while preserving `206–276 lux` median diffuse+reflected daylight. **`25°` nominal slats** align with the low `32.5°` winter sun (`96.8%` of unshaded mean, `140/285 >= 300 lux`) while cutting Equinox direct beam in half (`57.9%`). **`60°` steep slats** open toward high `56.5°` Equinox sun (`90.3%`, though reducing diffuse sky) while blocking direct solar beam incidence against low `32.5°` winter sun (`9.6%`, `0.0 lux` direct). *(Note: these are workplane illuminance metrics only; DGP glare is not evaluated.)*
2. **Negative controls (all PASS):**
   - Opaque shuttered aperture: max room illuminance `0.003329 lux` (`<= 0.2 lux` threshold — zero wall/frame leaks).
   - Night below-horizon (`00:00 PST`) and invalid slat state (`pose_090`): rejected fail-closed (`ValueError`).
   - Tampered frozen CAD SHA-256: rejected fail-closed by `doctor` and `extract_cad_window.py`.

---

## 5. Viewer-Ready Datasets for M3.3 (`#42`)

Committed under `experiments/invention-lab/lw-daylight-001/public/data/` with SHA-256 provenance in `manifest.json`:
- `room_geometry.json`: `4 × 5 × 2.7 m` room bounds, glazing cutout, `shade_full.glb` mount (`[-0.60, +0.60, 0.0]` in Three.js), material assumptions, and `285` sensor coordinates in both optical `[X, Y, Z]` and Three.js `[X, Z, -Y]`.
- `illuminance_results.json`: full direct-only, converged total, diffuse+reflected summaries, per-sensor 285-element lux arrays, M1 cross-check, convergence audit, and negative controls.
- `illuminance_grid.csv`: tidy `2,280`-row table (`2 skies × 4 states × 285 sensors`).
- `manifest.json`: SHA-256 integrity manifest binding `scenario.json`, all 6 frozen CAD source files, and all output datasets.

**Limitations:** Point-in-time CIE clear skies only (no EPW weather files, annual sDA/ASE, DGP glare, thermal/SHGC, or CFD); bare room with assumed neutral diffuse reflectances and single-value `T_vis = 0.70` glazing; future M3.3 furnishings will be visual-only unless explicitly modeled in Radiance.
