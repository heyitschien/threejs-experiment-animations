# Living Window — environmental science research roadmap

**Proposed follow-on curriculum · 2026-11-28 · documentation only, not execution authorization**

## Objective and starting point

Use the existing Living Window as a reusable scientific testbed to extend the Invention Lab from geometry and kinematics into optics, architectural daylight and fluid dynamics. Preserve the joy of inquiry rather than impose a product completion obligation. The frozen `invention-lab-v1.0` baseline is a sufficient starting point for optics: 51 named CAD bodies, thirteen linked slats, 0–60° motion, 60 × 4 mm slat section, 80 mm pitch, 1200 × 1500 × 100 mm frame. The baseline is not a completed climate-responsive product. Its passive vent bodies omit the original screen and damper envelopes; no physical ventilation, filtration, thermal, structural or automation claims follow from its kinematic tests.

Read [baseline acceptance](INVENTION-LAB-V1-BASELINE-ACCEPTANCE.md), [Living Window case study](INVENTION-LAB-LW-SHADE-002-CASE-STUDY.md), [four-layer architecture](INVENTION-LAB-ENGINEERING-ARCHITECTURE.md), [technology adoption](INVENTION-LAB-TECHNOLOGY-ADOPTION.md), [tool landscape](INVENTION-LAB-TOOL-LANDSCAPE.md) and the [original engineering brief](../reference/invention-lab/living-window/v0.2/ENGINEERING_BRIEF.md). The integrated starting record is main at b1a2d6c79b5a74db34a0f0212d9888db55037448. Pin the actual approved starting revision for each future experiment; do not alter the existing baseline tag or artifacts.

## Architecture: Python-orchestrated Radiance daylight simulation

Radiance (not Radiant) is a separate specialist light-transport engine, not a Python module or a Blender lighting mode. Python prepares geometry, optical materials, solar/sky inputs and sensor positions, invokes pinned solver executables, parses numerical results and records provenance. Start with existing Python/NumPy for direct ray intersection; adopt Radiance only at the room milestone. Ladybug's Sunpath can provide solar altitude and azimuth from location/date/time; weather/sky data are separate inputs. Honeybee-Radiance is an optional higher-level Python workflow when repeatable architectural model and recipe handling justifies it. No need to adopt Rhino/Grasshopper or install the entire ecosystem.

```mermaid
flowchart TD
  A[Approved CAD source and STEP poses] --> B[Blender to GLB visual asset]
  A --> C[CAD-derived analysis geometry and explicit optical surfaces]
  D[Python: parameters, time, location, sky, materials] --> E[Analytical rays or Radiance CLI]
  C --> E
  E --> F[Versioned numeric results and provenance]
  B --> G[Three.js room and interactive window]
  F --> G
  G --> H[Human exploration and independent review]
```

One source of dimensional truth, separate visual and scientific representations. Do not substitute display materials for measured optical properties: alpha is not visible transmittance, and RGB display color is not physical reflectance. Record coordinate conversion, units, component identity, orientation, pose and simplifications. The existing viewer creates directional/ambient/fill lighting and GPU shadow maps; its transparent glass is excluded from casting/receiving shadows. Blender exports meshes and materials, not its studio lights. Keep this real-time preview useful and distinguish it explicitly from solver results.

## Milestone 1 — LW-LIGHT-001: quantitative direct sunlight

**Question:** How much of a direct beam incident on the window aperture is geometrically blocked as slat angle and sun direction vary?

- Reuse the existing CAD parameters and named slat geometry; independent Python ray/rectangle or mesh intersections, with finite aperture/edge effects explicitly handled in the full model. Compare against the same aperture with slats removed.
- Freeze a simple periodic 2D analytic fixture first, then compare the full finite window. CAD convention: +Y indoors, +Z up, slat rotation -theta about +X; for normal-horizontal solar incidence, incoming ray slope dz/dy = -tan(alpha). In an infinite array of opaque rectangular slats of chord c, thickness t and pitch p, the projected blocked fraction is min(1, [c abs(sin(alpha-theta)) + t abs(cos(alpha-theta))]/[p cos(alpha)]) for 0 <= alpha < 90 degrees. Validate signs against CAD poses; oblique azimuth requires the correct profile angle or full 3D rays. Exclude sun behind the window and night from incident-beam ratios; handle grazing singularities explicitly. The earlier conversational schematic had an unverified angle-sign convention and is not evidence.
- Sweep the permitted angles and representative sun positions; report direct blocked/passing fractions, beam footprint and convergence with ray/sample resolution. Proposed acceptance: independent formula and ray result agreement within 1 percentage point on controlled periodic fixtures after convergence; limiting cases, wrong sign and missing-slat controls; declare tolerances before running. For finite CAD, report actual comparison and edge differences instead of forcing periodic equality.
- Deliver a reproducible Python CLI, scenario JSON, result CSV/JSON and an interactive cross-section/heatmap or overlay linked to the existing viewer. No Radiance install required to learn this first lesson. No claims about lux, diffuse sky, heat gain or annual savings.

## Milestone 2 — Living Room daylight laboratory

**Question:** How do actual window geometry, sky, time, orientation and interior surfaces affect light distribution in a room?

Start with a single rectangular room (proposed reference 4 m wide × 5 m deep × 2.7 m high; sill 0.6 m; existing window, no additional openings). Explicitly configurable room dimensions, wall/floor/ceiling reflectances, independently defined glazing visible transmittance, opaque slat material, geographic location (Los Angeles default), date/time/timezone, window azimuth, and slat angle. Use a simple furnished or unfurnished Scandinavian/Japanese-inspired room for visual context; furnishings excluded from the scientific model unless explicitly represented. Display which parameters are visual-only versus physically modeled.

1. Evaluate a pinned native Radiance build in an isolated environment, after approval. First benchmark a simple known light/geometry case and check actual installed binaries. Use Python to export CAD-derived surfaces and create Radiance material/sky files. Use appropriate sky conditions (e.g. a controlled clear sky, later weather-based sky with documented data), compile via oconv, and compute workplane illuminance using rtrace irradiance mode and documented RGB-to-photometric conversion. Use rpict for matched scientific render if useful; rcontrib/daylight coefficients later for repeated scenarios. Optional Ladybug solar-position/weather handling; Honeybee-Radiance later only if needed. Record Radiance version, solver flags, input hashes and runtime.
2. Compare identical room, glazing, sky, and sensor grid with/without shades, at representative angles and times. Report horizontal illuminance in lux, sensor coordinates, mean/min/max and distribution, direct sun footprint, and stated material/sky assumptions. Glare, annual daylight metrics and thermal gain require separate appropriately defined methods; do not infer them from lux alone.
3. Cross-check direct-only results against milestone 1 where geometry and inputs agree. Use an analytical fixture and sensitivity/convergence to sensor resolution and solver parameters (proposed target under 5% change in selected stable aggregate metrics, freeze thresholds and treatment of near-zero values before execution). Test no-sun/night, unobstructed case, opaque obstruction, stale-result rejection and coordinate/orientation mapping. No physical measurement validation claimed.
4. Provide an attractive Three.js room with the actual existing CAD-derived window, interior/exterior camera modes and controls for location, date/time, season, orientation, slat angle, glazing, surface reflectance/color and room dimensions. Visual changes can be immediate, but scientific overlays must be computed for the exact configuration or clearly marked as precomputed/interpolated within a validated domain. Initially use a small precomputed scenario library and offline solver CLI; custom scenarios require explicit new solver runs, not a public compute backend. Mark stale/unavailable overlays when parameters change. Provide lux legend, sensor grid, numeric comparison and reproducible run IDs. Scientific and visual modes must be distinguishable.

Outcome: a reusable geometry-to-optics-to-interaction workflow, applicable to Living Shelter and other solar-adaptive inventions. A beautiful result is desirable, but scientific credibility does not depend on photorealism.

## Milestone 3 — breathing chamber / pressure-flow

**Question:** What airflow can the original vent geometry support, and what is the cost of screens, baffles and filtration?

- Return to the archived v0.2 vent section; the latest shade-only CAD preserves baffles/canopy but omits insect screen and damper. Build a separate parametric vent coupon, proposed 300 mm wide, preserving slot/section proportions where appropriate. Compare bare opening, baffles, screen, open/closed damper and optional filter variant; don't treat a solid screen envelope as porous material.
- Begin with pressure-flow/orifice and buoyancy estimates, identify uncertainty in effective CdA, compare original assumptions and manufacturer data if available. Study both flow directions; pressure and temperature do not guarantee an upper exhaust. Use the original 0.25–10 Pa sweep as a proposed fixture with explicit pressure boundaries and air properties. Pressure-driven CFD is a separate step from coupled buoyancy or exterior wind.
- Only after approval, evaluate OpenFOAM in isolated, pinned environment; select appropriate flow model, derive fluid volume and mesh from authoritative CAD, document inlet/outlet/wall boundaries, validate against a simple channel benchmark, assess mass conservation, mesh convergence, pressure-flow trends and model sensitivity. Model screen/filter as porous resistance using defensible input data; do not claim PM2.5 removal or airflow adequacy without suitable data.
- Deliver pressure-flow curves, velocity/pressure fields or streamlines in the room/window viewer, with exact scenario metadata and uncertainty. Extend to two vents, room airflow or thermal coupling only if warranted. No physical fabrication, real-world compliance or indoor air quality claim.

## Why this order and where to stop

Optics first because the shade is already geometrically defined and can be analyzed using existing tools; it gives an independent low-cost reference for Radiance. The room second because daylight connects the object with a meaningful environment and yields reusable visualization and optical material contracts. Ventilation third because it needs a different physical model, missing vent details, fluid domain and resistance data; it merits its own bounded study rather than a premature multiphysics installation. These are recommended learning milestones, not a mandated sequence or a product backlog.

At each milestone, stop when there is a useful interactive result, reproducible evidence, explicit non-claims and a reusable lesson. The owner may choose to switch to the Living Hand, Wing, Shelter or Bicycle at any time. Thermal analysis (EnergyPlus), structural wind loading/FEA, virtual sensing or deterministic control are optional future branches, not prerequisites. No new orchestration framework, dependency installation, cloud compute, agent dispatch, deployment, fabrication or changes to the frozen baseline are authorized by this roadmap. Scientific tool adoption requires a bounded hypothesis, pinned dependencies, isolation, explicit approval, and independent review. Avoid investing in integrations without a real scientific question.

## Upstream references

- [Radiance manual pages](https://www.radiance-online.org/learning/documentation/manual-pages) and [daylighting methods](https://www.radiance-online.org/learning/tutorials/matrix-based-methods).
- [Ladybug Sunpath Python API](https://www.ladybug.tools/ladybug/docs/ladybug.sunpath.html).
- [Honeybee-Radiance sunpath API](https://www.ladybug.tools/honeybee-radiance/docs/honeybee_radiance.lightsource.sunpath.html).
- [OpenFOAM](https://openfoam.org/) and [macOS installation route](https://openfoam.org/download/macOS/). Local compatibility, installation and solver validation remain to be demonstrated.

**The inventions become our curriculum. The pipeline becomes our laboratory. Curiosity becomes our teacher.**
