# Living Window — R&D v0.2 (digital-only)
Separate invention concept alongside Leaf to Light; this does not change the approved status of the OCTO pipeline pilot or the released OCTO runtime. Original development brief is retained verbatim as a historical record. Its physical-test and manufacturing steps are hypothetical only: the owner has subsequently specified digital research, design, simulation and visualization only. No fabrication, purchasing, installation, deployment or claim of engineering certification.

## Repository contents
- ENGINEERING_BRIEF.md — original research, dimensions, first-order estimates and limitations.
- build_model.py — original CAD/mesh generator (59 components).
- geometry.json — original nominal geometry in mm, Z-up.
- preview.py — original concept board renderer.
- [STEP model](living_window.step), [GLB model](living_window.glb), and [concept board](concept_board.png) from the original v0.2 package.

### Original A–D visuals

| Phase | Assets |
| --- | --- |
| A · Concept | [Living Window hero](visuals/A01-Hero-Living%20Window_%20Climate-Responsive%20Design.png) |
| B · Geometry drawings | Blueprint [PNG](visuals/B01_blueprint.png) / [SVG](visuals/B01_blueprint.svg), section cutaway [PNG](visuals/B02_section_cutaway.png) / [SVG](visuals/B02_section_cutaway.svg), exploded assembly [PNG](visuals/B03_exploded_assembly.png) / [SVG](visuals/B03_exploded_assembly.svg) |
| C · Architectural context | [Interior](visuals/C01-Sunlit%20Scandinavian-Japanese%20Living%20Room-1.png) and [exterior](visuals/C02-Modern%20Windowed%20Home%20with%20Lush%20Landscaping-2.png) |
| D · Operating modes | [Operating modes illustration](visuals/D01-The%20Living%20Window_%20Operating%20Modes.png) |

The [visuals folder](visuals/) preserves the Phase B [notes](visuals/README.md), [generator](visuals/generate_visuals.py), and its local [geometry input](visuals/geometry.json). The geometry input is byte-identical to the model's geometry.json. Phase B is derived from the v0.2 geometry. Phases A, C, and D illustrate design intent.

All seven v0.2 package files match the historical SHA-256 inventory below. The four Phase A, C, and D images match the hashes recorded in [Issue #19](https://github.com/heyitschien/threejs-experiment-animations/issues/19). The ZIP and v0.1 proposal DOCX are outside this import.

Verify the [file inventory](SHA256SUMS) from this directory with `shasum -a 256 -c SHA256SUMS`.

## Reproduce in a local isolated Python environment
Dependencies: cadquery, numpy, trimesh, matplotlib. Original package did not pin versions. After reviewing dependencies, run `python build_model.py` followed by `python preview.py` from this directory. Generation writes living_window.step, living_window.glb, geometry.json and concept_board.png. The model includes schematic solid envelopes, not construction CAD. Original build reported GLB count and width/height checks; this repository handoff does not rerun engineering tests. Review output geometry and compare hashes; timestamps and dependency differences can change exports.

## Follow-up digital studies

Interactive Three.js visualization and optional bounded airflow or solar studies are separate efforts. Use the CAD as the geometry reference and document each study's assumptions, baseline, and limitations.

No physical prototype is planned. Generated concept renders are illustrative, not dimensional or simulation evidence.

## Original SHA-256 inventory
```
b0e61d18c0483dd785fde9a1cba12594cf52f8ad47f8245a8cd182c686742227  ENGINEERING_BRIEF.md
cfe08373177c6c915935747a335baac1335254e929ea3c48718202f2fcf3b1a2  build_model.py
627e768fbeac261dd4529d2d16e4341e832d7c01e58ea81fc19c4896f6c85a5d  concept_board.png
67a13cbca7ea0b27bcdf4ebd34f655977a1b4779b93a4a54e23b824b1014401e  geometry.json
f42feddec81052f6deb412405a31e37e0698c5c73f61e660a7c038a8fa26ea8f  living_window.glb
62d126fed96c7b1f5aebd5b298edf69499ee78cc274ecdc9c53700148f0b45dc  living_window.step
cc8fda592baf8d57127cbe65dd9cb1784f4a0878316a881f58edb2987d5158f4  preview.py
090768a48a739f2c09526a4d1386421c25d65b3702b01a1e2e84e66453771064  living_window_v02_package.zip
d177fcee91169dabd7c88c9384ae85558d03eb923932a6c69e3c6fc8f6f77e52  invention_001_living_window_pr.docx
```
