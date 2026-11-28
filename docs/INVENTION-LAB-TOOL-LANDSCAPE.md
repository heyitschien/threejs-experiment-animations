# Agent-operated CAD and architecture landscape — review as of 2026-11-24

> **Research inventory, not an integration test.** Links below were reviewed from primary project documentation, source repositories or published research. Availability, versions, licenses, costs and tool interfaces can change; recheck and pin at kickoff. A project's advertised capability is **not** a capability proven in OCTO.

> **2026-11-24 Session 0 update:** direct CadQuery 2.8.0 and an isolated agentcad 0.8.1 CadQuery-mode smoke test were run. Direct CadQuery was selected for the calibration pipeline; see the [measured setup receipt](../experiments/invention-lab/session-0/README.md). Other projects in this landscape remain research-only.

[Decision and pilot](INVENTION-LAB-PROPOSAL.md) · [Lab session playbook](INVENTION-LAB-SESSION-PLAN.md) · [OCTO evidence](EVIDENCE-INDEX.md)

## Our buy/adopt/build decision

**Default:** write the smallest CAD source scripts we need, **reuse** mature CAD/graphics frameworks, and **evaluate** agent-native wrappers before implementing a custom tool bridge. Add a library only when it clears a bounded smoke test. MCP is a tool transport, not a substitute for checking geometry or engineering assumptions.

| Layer | Open-source candidate and primary source | Cost/license | Proposed disposition |
| --- | --- | --- | --- |
| Parametric CAD source | [CadQuery](https://cadquery.readthedocs.io/en/latest/) / [GitHub](https://github.com/CadQuery/cadquery) | Free, Apache-2.0 | **SELECT first:** Python scripted solids, STEP and mesh export; minimize new dependencies |
| Alternative CAD-as-code | [build123d](https://build123d.readthedocs.io/en/stable/) / [GitHub](https://github.com/gumyr/build123d) | Free, Apache-2.0 | **HOLD as alternate:** modern typed/algebraic CAD API, strong agent-tool ecosystem; not simultaneous source of truth |
| CAD GUI and checks | [FreeCAD](https://github.com/FreeCAD/FreeCAD) / [Python scripting](https://github.com/FreeCAD/FreeCAD-documentation/blob/main/wiki/Python_scripting_tutorial.md) | Free, LGPL-2.1 | **OPTIONAL STEP verifier**; use for dimensions, solid inspection, and later engineering review |
| 3D materials/rendering | [Blender](https://www.blender.org/about/) / [Python API](https://docs.blender.org/api/current/) | Free, GPL | **REUSE proven OCTO Blender automation**, matched camera/lights, material evidence |
| Browser interaction | [Three.js](https://threejs.org/) / [glTF loader](https://threejs.org/docs/pages/GLTFLoader.html) | Free, MIT | **REUSE proven OCTO browser know-how**, but isolate the invention viewer from the released octopus |
| Architecture semantics | [Bonsai Studio](https://bonsaibim.org/studio.html) / [IfcOpenShell](https://docs.ifcopenshell.org/introduction.html) | Free, open source; Bonsai describes itself as **alpha** | **LATER:** IFC/BIM model, classifications and building elements; GLB alone is not BIM |
| Daylight/environment | [Ladybug Tools](https://www.ladybug.tools/about) / [Honeybee](https://github.com/ladybug-tools/honeybee) | Open-source Python tools; commonly used proprietary Rhino/Grasshopper interface is **not** free | **LATER / optional:** first run simple controlled shadow study; use Radiance/EnergyPlus studies only when justified |
| Structural finite-element analysis | [FreeCAD FEM workbench](https://github.com/FreeCAD/FreeCAD-documentation/blob/main/wiki/FEM_Workbench.md) (Gmsh / CalculiX) | Open-source tools; setup and solver availability vary | **NOT in pilot 1**; load cases, material models and expert validation required |

**Commercial reference, not a dependency:** [Autodesk Fusion generative design](https://help.autodesk.com/view/fusion360/ENU/?contextId=GD-OVERVIEW) already uses geometry and manufacturing constraints to produce design alternatives, but subscription/cloud workloads can cost money. [Rhino/Grasshopper](https://www.ladybug.tools/about) is a mature architectural parametric interface but Rhino is proprietary. We can learn from the workflows without buying those stacks.

## Agent-native projects: investigate before duplicating

| Project | What its maintainers say it does | How to evaluate in OCTO Lab | Disposition |
| --- | --- | --- | --- |
| [agentcad](https://github.com/jdilla1277/agentcad) / [docs](https://agentcad.dev/docs) | CLI/MCP for build123d-native, CadQuery-compatible CAD execution, STEP/mesh export, PNG views, metrics, validity checks and a Three.js preview | Run a no-network, disposable one-part example and inspect artifact provenance, version, geometry, cleanup, attack surface, and license | **FIRST existing orchestration candidate**; don't assume maturity or install globally |
| [blwfish/freecad-mcp](https://github.com/blwfish/freecad-mcp) | Community FreeCAD tool server with modeling operations | Only if an agent needs interactive or headless FreeCAD actions that Python scripting alone cannot provide | **DEFER** pending need/security review |
| [CADPilot](https://github.com/LBurny/cadpilot) | Agent-controlled constrained sketches, part features, assemblies, journal/review | Compare with FreeCAD's native scripting and check actual tool/OS compatibility | **DEFER** to assembly/constraint study |
| [CADGenBench](https://github.com/huggingface/cadgenbench) / [agent baseline](https://github.com/huggingface/cadgenbench/blob/main/src/cadgenbench/baseline/agent.py) | Research benchmark; reference agent iterates Python CAD source after seeing generated STEP renders and validity feedback | Reuse its **methodology** for validity and render-inspect-revise loops; do not claim its scores as our results | **BENCHMARK REFERENCE** |

The useful pattern already exists: *code → exact solid → render/check → feedback → revise*. OCTO should contribute a verified **inter-application** case study (CAD authority → visualization → browser → measured comparison), not an unneeded replacement for these toolchains.

**Security and repeatability:** Generated Python may execute arbitrary code. Run experiments in an isolated environment/worktree with scoped filesystem access, no secrets, minimized network access and explicit user approval for installation or external actions. Review project license, dependency tree, versions, installed binaries, model tokens and failure behaviors first. Capture what was actually tested rather than inheriting README marketing claims.

## Prior art and design value: bamboo and nature

- [2024 review of raw bamboo connections](https://www.mdpi.com/2075-5309/14/4/1126) documents clamp, capped, parametric and printed connection concepts. Another generic connector is **not inherently novel**.
- [2021 removable bio-composite joint study](https://infoscience.epfl.ch/entities/publication/e5a0be91-347d-4224-9d01-98696efa671c) reported physical compression testing. Do not transfer that study's rating to a different geometry or material.
- [ISO 22156:2021](https://www.iso.org/standard/73831.html) addresses structural design of certain round-bamboo building systems. It is **not** blanket approval to design/build a pavilion without a structural professional and applicable local review.

**Design choice:** a non-load-bearing **leaf/bamboo-inspired shade screen** offers a stronger first demonstration because it tests CAD variation, visual communication, and controlled shading/volume tradeoffs. It does **not** prove that biomimetic geometry outperforms straight slats; the study should measure and report the outcome. A connector stays on the backlog as a small mechanical geometry-calibration alternative.

## Format ownership and interoperability traps

| Format | Use | Limit |
| --- | --- | --- |
| Python + explicit parameter schema | **Authoritative editable parametric design** | Maintain versioned source and units; not itself a physical proof |
| STEP | Precise B-rep solid interchange between CAD tools | Does not preserve all original CadQuery feature-editing history; check imported units and topology |
| STL / OBJ | Tessellated manufacturing or visual intermediate | Triangle approximations, not parametric models; STL does not reliably specify units |
| GLB / glTF | Efficient browser visual model (also for Blender delivery) | Geometry/material fidelity is conversion-dependent; browser rendering is not a mechanical simulation |
| IFC via IfcOpenShell / Bonsai | Building elements, metadata, and interoperability | Separate semantic modeling work; converting CAD geometry to GLB does **not** produce BIM |

Check winding/solidity, volume, bounding box, orientation, explicit mm↔meters convention, tessellation deviation, and provenance at each boundary. FreeCAD's [CheckGeometry](https://github.com/FreeCAD/FreeCAD-documentation/blob/main/wiki/Part_CheckGeometry.md) is an example of a CAD validity check, not proof of construction safety.

## Research refresh checklist for the integration session

- [ ] Confirm current Python / CadQuery / OCP compatibility on the chosen machine.
- [ ] Check the latest release, license, maintained branches, dependencies, and security surface of agentcad; then either accept it for a **small** smoke test or use direct CadQuery scripts.
- [ ] Confirm Blender version, Python API and tessellation/export route; verify glTF import with the project's Three.js version.
- [ ] Confirm any FreeCAD executable and STEP-import support without installing an unnecessary second geometry system.
- [ ] Capture the date, URLs, exact versions, changes from this inventory and the rationale for every dependency.
- [ ] If architectural IFC or Radiance simulation is proposed, make a **new** decision gate rather than silently expanding pilot 1.

**Research classification:** project capabilities above are **documented by their maintainers or published authors**; **installation, compatibility, security, and scientific accuracy in our environment remain unvalidated** until the lab executes the tests.


## 2026-11-28 — Specialist scientific instruments and Apple Silicon

Companion: [Four-layer engineering architecture and Living Series curriculum](INVENTION-LAB-ENGINEERING-ARCHITECTURE.md). Preserve the earlier research above. This dated supplement is a selection guide, not a dependency list. Public documentation was refreshed November 28, 2026 for the candidates with explicit compatibility notes below; other entries remain research pointers. Check actual release, license, binary architecture, OS/Python requirements, cost, security and reference-case performance before adopting. No new installation or simulation execution authorized.

### Geometry-to-physics instrument map

| Instrument / primary documentation | Good for | Proposed CAD-to-analysis interface | M3 Max disposition |
| --- | --- | --- | --- |
| [CadQuery](https://cadquery.readthedocs.io/) / OCP | Dimensioned solids, assemblies, interference and parameter variations | Python source + STEP; stable IDs, explicit units and pose transforms | **Existing proven local foundation**; keep pinned toolchain |
| [Blender Python](https://docs.blender.org/api/current/) / [Three.js](https://threejs.org/) | Studio rendering, model inspection, interactive parameters, simulation-result presentation | CAD-derived tessellation, GLB in meters, scientific fields/trajectories separately | **Existing demonstrated pipeline**; artistic rendering is not physics evidence |
| Python / NumPy | Analytical mechanics, direct-beam shadow calculations, heat-balance screening, data processing | CAD parameters and measured geometry; JSON/CSV result tables | **First choice** for small questions; no additional framework necessary |
| [MuJoCo](https://mujoco.readthedocs.io/en/latest/programming/) | Rigid-body dynamics, joints, actuators, contacts, tendon-driven robotics | MJCF or URDF with CAD-derived visual/collision meshes, body frames, inertia, masses, joints, friction and actuator properties | **First new simulation candidate**; documented native arm64 macOS libraries; actual local smoke test pending |
| [Project Chrono / PyChrono](https://api.chrono.projectchrono.org/pychrono_installation.html) | Multibody mechanisms, vehicle/suspension dynamics and contact | Rigid bodies and constraints constructed from CAD; inertial data, contact/force models | Later if MuJoCo insufficient; macOS packages documented, verify exact arm64 package/modules and Python compatibility |
| [NASA OpenVSP](https://openvsp.org/download.php) / [VSPAERO](https://www.nasa.gov/reference/openvsp-vspaero-basics/) | Parametric aircraft design, aerodynamic forces and design sweeps | Reconstruct native wing sections from shared CAD parameters or [import compatible geometry](https://www.nasa.gov/reference/openvsp-file-import/); verify planform and reference areas | **First flight candidate**; arm64 macOS packages listed; separate Python environment if required; potential-flow limitations |
| [OpenFOAM](https://openfoam.org/download/macos/) | CFD: airflow, pressure, fluid transport and heat transfer with appropriate solver | CAD-derived watertight surfaces, fluid domain and mesh, inlet/outlet/wall conditions, fluid properties; VTK/CSV output | Later; official macOS path uses Linux VM (Multipass), [arm64 packages](https://openfoam.org/download/14-macos/) documented; [Docker alternative](https://www.openfoam.com/download/openfoam-installation-on-mac-using-docker) from other distribution; do not mix releases blindly |
| [Gmsh](https://gmsh.info/) + [CalculiX](https://www.calculix.de/) / FreeCAD FEM | Finite-element meshing, stress, displacement, buckling screening | STEP geometry → element mesh, materials, constraints and loads → solver-native inputs/results | Gmsh arm64 downloads documented; CalculiX binary/build and integration remain unverified on host; start with analytical beam before FEA |
| [Radiance](https://github.com/LBNL-ETA/Radiance) | Physically based daylight, illuminance, glare and optical distribution | CAD-derived surfaces plus optical materials, light/sky model, sensor grid and view | macOS arm64 build/test support documented; adopt when direct geometric shadow study is insufficient |
| [EnergyPlus](https://github.com/NatLabRockies/EnergyPlus/releases) | Building energy balance, glazing/shading, HVAC and annual weather scenarios | Thermal zones, envelope surfaces, constructions, schedules, weather, HVAC assumptions; not raw detailed mechanical CAD | arm64 macOS release packages documented; later; simplified room model before whole building |
| [Ladybug Tools / Honeybee](https://www.ladybug.tools/honeybee.html) | Environmental model orchestration, daylight and thermal workflows | Building geometry/semantic model to Radiance and EnergyPlus/OpenStudio | Later; confirm Python/solver version alignment; do not assume proprietary Rhino/Grasshopper is required or free |
| [IfcOpenShell / Bonsai](https://docs.ifcopenshell.org/) | BIM, building element classifications and relationships | Author semantic IFC elements with linked geometry and metadata | Later architecture study; verify arm64 distribution, no mandatory BIM migration |
| [Newton](https://newton-physics.github.io/newton/1.2.1/guide/installation.html) | Emerging robotics physics, scalable contact/dynamics | Solver-native bodies/meshes, joints, materials and controls | Watch list: documented macOS CPU-only limitations; no CUDA/RTX on M3; avoid assuming full GPU capability |
| [NVIDIA Isaac Sim / Isaac Lab](https://docs.isaacsim.omniverse.nvidia.com/latest/installation/requirements.html) | Rich robot worlds, sensors, synthetic data, policy training | USD/robot assets and collision/inertial semantics; separate robot/environment definitions | Defer full Isaac Sim: documented Linux/Windows and NVIDIA GPU requirements; remote/cloud only with explicit authorization; distinguish Newton-only route |
| [nTop](https://support.ntop.com/hc/en-us/articles/360061698333-System-Requirements-Guide) | Implicit geometry, lattice structures, computational optimization | Parameterized geometry/field constraints and validated structural analysis | Commercial reference, desktop Windows-only per vendor; defer purchase/remote evaluation |

### Agent-native tools and mechanical vocabulary

| Tool / source | Reuse opportunity | Decision |
| --- | --- | --- |
| [AgentCAD](https://agentcad.dev/docs) | Existing CAD execution, inspect/render/check and CLI/MCP workflows | Previously evaluated isolated 0.8.1; direct CadQuery remains authority due to compatibility/dependency tradeoffs. Revisit on a concrete need, not a migration |
| [Text-to-CAD](https://github.com/earthtojake/text-to-cad) | Agent skills for scripted CAD, engineering drawings, robot description/validation, CAD previews | Study relevant skills, pin commits; compare one task before adopting. Upstream installer can modify multiple agents and enable updates; do not run it wholesale or enable fabrication-service actions |
| [Zoo Zookeeper / Agent API](https://zoo.dev/docs/developer-tools/agent-api) | Conversational CAD and KCL-based modeling/inspection; commercial comparison with local workflows | Research/reference; cloud proprietary engine and potentially billable agent/API; no credentials, uploads, subscriptions or dependency switch without approval |
| [step.parts](https://step.parts/) | Standard part vocabulary and potential geometry references | [LW-SHADE-001 trial](https://github.com/heyitschien/threejs-experiment-animations/issues/24) found nominal washer match but unresolved redistribution rights and another thickness discrepancy. Verify license, dimensional accuracy, provenance before reuse; procedural originals preferred for this pilot |
| [CQ Warehouse](https://github.com/gumyr/cq_warehouse) / [PyLinkage](https://github.com/HugoFara/pylinkage) | Reusable mechanical hardware and planar linkage analysis | Deferred; verify current licensing, API and compatibility before a bounded experiment. Existing explicit parallelogram oracle is simpler today |

### Adoption sequence and small reference cases

1. **Now:** preserve existing CAD → Blender → Three.js + validation and run a small Python solar-angle/occlusion study on the Living Window when authorized. No new engine required.
2. **Dynamics:** a MuJoCo hinge or pendulum with known analytical behavior before adaptive hand/gripper. Compare time step and measured motion; use separate collision representations where appropriate.
3. **Flight:** an OpenVSP/VSPAERO simple wing; verify geometry and lift trend against a reference before investigating biomimetic alternatives.
4. **Structures and environment:** analytical beam then Gmsh/CalculiX; simple room/surface daylight study then Radiance; energy balance then EnergyPlus. Introduce each only when the question needs it.
5. **CFD and advanced robotics:** simple channel-flow reference then vent/wing flows; benchmark computational cost and convergence. Chrono/Newton/Isaac/nTop remain optional alternatives, not prerequisites.

For M3 Max 48 GB, prioritize native arm64 CPU workflows, small meshes and modest parameter sweeps; do not assume unified memory substitutes for NVIDIA GPU support. Keep per-solver environments separate rather than alter the pinned CAD runtime. Record wall time, peak memory and numerical sensitivity. Cap concurrent heavy workloads. No cloud charges or installs by default. Reuse the existing execution/validation infrastructure and protect credentials, model data, and publication boundaries.

**Status:** CAD-to-web demonstrated; specialist simulation integrations remain candidates, not completed or locally benchmarked capabilities. Review source and terms at kickoff. This supplement does not supersede evidence records or authorize execution.
