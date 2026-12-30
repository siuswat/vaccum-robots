# Dreame L50 Ultra CE — 3D Vacuum Robot Simulation Design

**Date:** 2026-12-30
**Repository:** `siuswat/vaccum-robots`
**Reference Hardware:** [Dreame L50 Ultra CE](https://www.dreametech.com.hk/products/dreame-l50-ultra-ce)

## 1. Intent & Why

The user wants a relaxing, visually rich **3D vacuum robot simulation game** modeled closely after the **Dreame L50 Ultra CE**. The core pleasure of the experience is **watching the robot clean autonomously like a real robot vacuum from multiple switchable camera angles** — observing its LiDAR navigation, extending side brush, swinging mop pad along baseboards and chair legs, automatic mop lift onto rugs, visible dust/stain pickup, and smooth return to its PowerDock base station.

## 2. Goals, Non-Goals & Anti-Goals

### Goals
- **Authentic Dreame L50 Ultra CE look & kinetics**:
  - Accurate physical proportions: robot `350 × 350 × 97 mm` (satin white round body, metallic-rimmed top LDS LiDAR turret with spinning optical emitter, front 3DAdapt™ dark sensor window, top status buttons/LED ring), PowerDock™ `457 × 340 × 590 mm` (rounded matte-white tower, dust-bag front panel, recessed AceClean™ DryBoard washboard bay & ramp, top translucent clean/dirty water tanks, front status LED).
  - Animated **SideReach™** extendable side brush swinging outward (`+45 mm`) along walls and into corners.
  - Animated **MopExtend™ RoboSwing** dual spinning rear mop pads, with the right pad swinging outward (`+40 mm`) along baseboards/furniture legs and **both pads lifting `10.5 mm`** automatically whenever rolling onto rugs/carpets.
  - Brief automated **PowerDock™ maintenance sequence** (~6 s: auto-empty → 80°C hot-water mop wash with gentle steam wisps → hot-air dry → ready) when docking completes.
- **Real-robot autonomous cleaning**:
  - Pressing **Start** undocks the robot and launches room-by-room autonomous cleaning: perimeter/edge pass first (right side toward walls so SideReach™ and MopExtend™ visibly hug edges), followed by neat parallel back-and-forth (boustrophedon) stripes, steering smoothly around furniture legs and floor obstacles, then automatically returning to base when done.
  - Pressing **Pause** immediately freezes movement and winds down brushes/mops in place; pressing **Start** resumes seamlessly from the exact paused point.
  - Pressing **Home** retracts flex arms, raises mops for dry transit, computes an A\* shortest path around obstacles back to the PowerDock approach point, rotates 180°, backs onto the ramp, and runs dock maintenance.
  - **Battery stays permanently at 100%** in all states (never drains, never triggers low-battery recall).
- **5 switchable camera views** (keys `1`–`5` or HUD buttons) with smooth cubic-eased transitions (~0.55 s):
  1. **Orbit (Dollhouse)** *(default)* — free 360° damped orbit/zoom over the full flat; tall North/West exterior walls auto-fade cleanly when the camera moves behind them (while keeping directional window shadows intact via shadow casting), and interior partitions stay softly cutaway-height (`1.55 m`).
  2. **Follow** — smooth low chase camera trailing behind the robot with wall-avoidance raycast pull-in.
  3. **Robot POV** — first-person bumper/LiDAR-height floor view (side brush peeking at lower right).
  4. **Edge Close-Up** — low grazing rear-right macro angle framed along the robot's right flank (seeing the extending SideReach™ brush, swinging MopExtend™ pad, 10.5 mm rug lift, and damp mop sheen), with raycast pull-in so it never clips inside walls or drywall during tight edge hugging.
  5. **Top-Down** — architectural bird's-eye view of the entire flat to watch systematic cleaning stripes fill room by room.
- **Satisfying visible cleaning feedback**:
  - High-craft multi-room apartment (`9.6 m × 7.6 m`) with 5 rooms (Living Room, Dining Area, Kitchen, Bedroom, Hallway/Entryway), realistic beveled furniture, sunlit windows, hardwood/tile/rug materials, and a one-click **Reset Mess** button to re-dirty the floor anytime.
  - Three layered cleaning visuals: live-erasing floor dirt/scuff canvas mask, glistening wet-mop sheen canvas trail (on hard floors only, gradually drying over ~20 s, disabled when mops lift on rugs), and ~750 instanced 3D dust/crumb/pet-hair particles visibly swept inward and vacuumed up.
  - Collapsible Dreame-style live **2D LiDAR Mini-Map** showing discovered walls, cleaned area, path trail, live laser scan points, dock, and robot pose.

### Non-Goals
- Manual WASD/joystick driving of the robot (cleaning is autonomous).
- Battery drain, charging timers, dustbin-full failures, or water-tank depletion mechanics.
- Interactive "drop mess" painter or multiple selectable apartment floor plans (user explicitly chose Option 1: one richly detailed apartment + Reset Mess).
- Backend server, multiplayer, user accounts, or persistent cloud save state.

### Anti-Goals (What Would Make This Feel Broken Even If It Runs)
- **Random bumper-bounce movement** instead of real systematic LiDAR edge + parallel-stripe room-by-room cleaning.
- **Robot clipping through walls, baseboards, chair legs, or the PowerDock**, or getting stuck oscillating in corners.
- **Flat, blocky untextured boxes** or harsh dark-mode neon/dashboard UI cluttering the 3D viewport.
- **Jarring camera snaps** or walls obstructing Follow/Orbit views.

## 3. Constraints

- **Offline/static HTTP web app** living inside the `siuswat/vaccum-robots` repository (no external runtime API dependencies, no external 3D model URLs — all 3D geometry and PBR textures are procedurally generated cleanly in code). Builds with Vite (`base: './'`) as standard ES-module static files in `dist/` for HTTP hosting (e.g., `npm run dev` / `npm run preview` / GitHub Pages), not `file://` direct open.
- **Desktop-first responsive layout**: tuned primarily for desktop browsers with WebGL2 and keyboard shortcuts, while adapting cleanly to tablet/mobile viewports (touch orbit controls, collapsible mini-map, wrapping bottom control bar, and `devicePixelRatio` capped at `2`).
- **60 FPS smoothness** with fixed/clamped simulation timestep (`dt <= 0.05 s`) so tab switching never causes tunneling.
- **Single source of truth for geometry & collision**: apartment room walls, doorways, rugs, PowerDock, and furniture obstacle footprints are defined once in a shared layout module and consumed by both the 3D scene builder and the `0.05 m` occupancy grid.
- **Modern web accessibility & clean styling**: semantic HTML, Vanilla CSS (no Tailwind), keyboard shortcuts (`Space` Start/Pause, `H` Home, `1`–`5` views), crisp frosted-glass light HUD.

## 4. Approaches Considered

| Approach | Summary | Trade-offs |
|---|---|---|
| **1. Vite + TypeScript + Three.js + Vanilla CSS (Selected)** | Modular TypeScript separating simulation/navigation (`simulation/`), Three.js PBR scene & live canvas layers (`scene/`), and frosted-glass HUD/minimap (`ui/`), with Vitest tests for autonomous navigation and state machine. | Requires standard `npm install` / `npm run dev` (builds cleanly to static `dist/`), in exchange for maximum visual quality (`PMREMGenerator` + `RoomEnvironment`, `RoundedBoxGeometry`, ACES Filmic lighting, direct 60 FPS canvas-texture updates), type safety, and automated navigation verification. |
| **2. Zero-Build Vanilla HTML/JS + Three.js (CDN/ESM)** | Plain HTML/CSS/JS with no build step. | Simpler repo layout, but lacks TypeScript safety, complicates unit testing of pathfinding, and depends on external CDNs or committing large vendored bundles. |
| **3. React + React Three Fiber** | Declarative JSX wrapper around Three.js. | Heavier dependency stack and unnecessary reconciler indirection for a minimal floating HUD over an imperative 60 FPS simulation loop. |

**Decision:** User selected **Approach 1** (also recommended for best visual quality and navigation reliability).

## 5. Decided Design Details

### 5.1 Apartment Floor Plan (`9.6 m × 7.6 m`, Y-up, `1 unit = 1 m`)
- **Architectural Cutaway Walls**: North (`z = 0`) and West (`x = 0`) exterior walls stand at `2.6 m` with recessed sunlit windows casting warm directional sunlight across the floor; South (`z = 7.6`) and East (`x = 9.6`) exterior walls stand as clean `0.45 m` cutaway walls with full baseboards (`0.08 m` tall) so Orbit and Top-Down are never blocked while low cameras see complete walls. Interior partition walls stand at `1.55 m` with clean top trim and wide open doorways (`1.1 m–1.4 m`, > 3× robot diameter).
- **Rooms & Clearance Layout**:
  1. **Living Room** (`x ∈ [0.0, 5.4], z ∈ [0.0, 4.2]`, warm oak planks):
     - PowerDock™ against North wall at `x = 1.15, z = 0.08` facing `+Z` (approach point `(1.15, 1.10)`, `> 0.75 m` side clearance, `> 1.2 m` front clearance).
     - TV console (`x ∈ [2.15, 4.55], z ∈ [0.08, 0.52]`), potted monstera near `(4.95, 0.45)`, L-sofa along West wall (`x ∈ [0.10, 0.98], z ∈ [1.25, 3.70]`), lounge armchair (`x ∈ [4.25, 5.05], z ∈ [2.95, 3.75]`).
     - Low-pile woven area rug (`x ∈ [1.55, 4.05], z ∈ [1.45, 3.25]`, `0.008 m` thick) — primary **10.5 mm mop lift + Carpet Boost** showcase.
     - Rounded oak coffee table (`x ∈ [2.15, 3.45], z ∈ [1.95, 2.70]`, top height `0.42 m`) on 4 slim corner legs (`radius 0.035 m`, centers inset `0.05 m` at `x = 2.20 / 3.40`, `z = 2.00 / 2.65` → `0.65 m` center-to-center depth spacing, leaving clear passable corridors under `0.21 m` inflation) so the `0.097 m` tall robot glides right under the tabletop and weaves around its legs.
     - Pair of house slippers (`x = 4.65, z = 1.35`) as a visible 3DAdapt™ floor obstacle.
  2. **Dining Area** (`x ∈ [5.4, 9.6], z ∈ [0.0, 4.2]`, continuous warm oak planks, open to Living Room):
     - Dining table (`x ∈ [6.65, 8.55], z ∈ [1.35, 2.65]`, top height `0.75 m`) on 4 slim corner legs + 4 staggered dining chairs modeled as **solid padded obstacle footprints** (our call: prevents unrealistic chair-leg trapping while keeping clean perimeter walkways `≥ 0.55 m` and allowing the robot to glide through the open ends under the table); sideboard against East/North wall.
  3. **Bedroom** (`x ∈ [0.0, 4.0], z ∈ [4.2, 7.6]`, warm oak planks; doorway to Hallway on `x = 4.0, z ∈ [4.6, 5.7]`):
     - Low platform bed against West wall (`x ∈ [0.10, 2.15], z ∈ [5.15, 6.85]`), two nightstands (`x ∈ [0.10, 0.60]`, at `z ∈ [4.45, 4.95]` and `z ∈ [7.00, 7.45]`), wardrobe (`x ∈ [2.60, 3.85], z ∈ [7.00, 7.50]`), and a woven bedside runner rug (`x ∈ [2.35, 3.45], z ∈ [5.25, 6.75]`) as a second carpet-lift showcase.
  4. **Hallway / Entryway** (`x ∈ [4.0, 5.6], z ∈ [4.2, 7.6]`, oak planks; open north at `z = 4.2`, doorways to Bedroom at `x = 4.0, z ∈ [4.6, 5.7]` and Kitchen at `x = 5.6, z ∈ [4.6, 5.7]`):
     - Compact entry shoe bench along South wall (`x ∈ [4.20, 5.40], z ∈ [7.05, 7.48]`).
  5. **Kitchen** (`x ∈ [5.6, 9.6], z ∈ [4.2, 7.6]`, matte light travertine tiles with grout; wide passthrough to Dining on `z = 4.2, x ∈ [6.2, 7.6]` + doorway to Hallway on `x = 5.6, z ∈ [4.6, 5.7]`):
     - L-shaped cabinetry along East wall (`x ∈ [8.95, 9.52], z ∈ [4.35, 7.50]`) and South wall (`x ∈ [6.80, 8.95], z ∈ [6.95, 7.50]`) with recessed toe-kick, quartz counter, sink/cooktop, refrigerator, and a pet feeding mat with bowls near `(6.10, 6.95)` as a 3DAdapt™ obstacle.

### 5.2 Autonomous Cleaning & State Machine
- **Grid & Pre-Mapped Planning** *(our call)*: `0.05 m` occupancy grid (`192 × 152` cells) with obstacle inflation (`robotRadius 0.175 m + clearance 0.035 m = 0.21 m`) for guaranteed collision-free **pre-mapped navigation** (fixed room order + A\* over the shared layout grid). The 2D LiDAR mini-map **progressively reveals walls and scanned floor** via live virtual laser rays for authentic Pathfinder™ visual discovery while keeping navigation deterministic.
- **Arm Extension Clamping** *(our call)*: Rather than raising global inflation above `0.21 m` (which would narrow under-table clearances), `SideReach™` (`+45 mm` target) and `MopExtend™` (`+40 mm` target) visually clamp their throw to the live right-side raycast distance minus `~3 mm` so pads and brush kiss baseboards/legs cleanly without piercing geometry.
- **Drive Speed & Presets** *(our call)*: Base speed at **`1×` is `0.45 m/s`** (smooth, watchable pacing — finishes the apartment in roughly ~9–11 min rather than 20+ min at raw `0.28 m/s`), with HUD speed presets **`1× / 2× / 4×`** (`0.45 / 0.90 / 1.80 m/s`, ~2.5 min full run at `4×`). Turning and dock approach scale smoothly to remain graceful at all speeds.
- **States & Transitions**:
  - `DOCKED_IDLE` — Seated in PowerDock, battery `100%`. `Start` → `UNDOCKING`.
  - `UNDOCKING` — Reverses `0.65 m` off ramp to `(1.15, 1.10)`, rotates 180°, enters `CLEANING`.
  - `CLEANING` — Cleans rooms sequentially (`Living Room → Dining Area → Kitchen → Hallway → Bedroom`). Per room: (1) perimeter/edge contour pass with right side facing walls/obstacles so SideReach™ and MopExtend™ visibly extend along baseboards and legs; (2) parallel boustrophedon stripes (`0.26 m` lane spacing) covering all remaining walkable interior cells; A\* with line-of-sight smoothing connects segments and room transitions. On completion → `RETURNING_HOME`.
  - `PAUSED` — Triggered by **Pause** from `UNDOCKING`, `CLEANING`, or `RETURNING_HOME`. Freezes pose, saves prior state & waypoint queue, winds down motors, pauses timers and wet-trail evaporation. **Start** resumes exact saved state; **Home** switches to `RETURNING_HOME`.
  - `RETURNING_HOME` — Triggered by **Home** (from `UNDOCKING`, `CLEANING`, `PAUSED`) or completion. Retracts flex arms, lifts mops `10.5 mm` for dry transit, plans A\* path to `(1.15, 1.10)`, travels smoothly, then enters `DOCKING`.
  - `DOCKING` — Aligns rear toward dock (`yaw = 0` facing `+Z`), reverses slowly onto PowerDock ramp until seated at `(1.15, 0.30)`, enters `DOCK_MAINTENANCE`.
  - `DOCK_MAINTENANCE` — Plays ~6 s automated sequence (`Auto-Empty` 2 s → `80°C Hot-Water Mop Wash` 2.5 s → `Hot-Air Dry` 1.5 s) then enters `DOCKED_IDLE`. Interruptible immediately by **Start**.
- **Edge Cases**:
  - Pressing **Reset Mess** regenerates dirt mask, clears wet sheen, clears cleaned path trail on the mini-map (keeping already-mapped walls intact, like a real robot vacuum), respawns 3D debris, and resets cleaned % to `0%`; if currently `CLEANING` or `PAUSED`, cleanly rebuilds the full-home coverage queue starting from the current room; if `DOCKED_IDLE`, remains docked ready for Start.
  - Pressing inapplicable controls (`Pause` while docked/paused, `Start` while actively cleaning, `Home` while docked/homing) is cleanly disabled / no-op.

### 5.3 Visual Quality & HUD Design (Our Calls)
- **Rendering**: `THREE.WebGLRenderer` with antialiasing, `ACESFilmicToneMapping`, `PCFSoftShadowMap`, and `PMREMGenerator` + `RoomEnvironment` for realistic reflections on the Dreame's satin-white shell, metallic LiDAR rim, and glistening freshly-mopped floor trails.
- **Materials & Geometry**: Procedural PBR canvas textures (wood grain + normal/roughness, travertine tile + grout, woven rug fibers, brushed metal); `RoundedBoxGeometry` for beveled PowerDock, sofa, cushions, cabinets, and furniture.
- **HUD**: Minimal frosted-glass light theme keeping the 3D apartment front and center:
  - Top-left: Status pill (`Dreame L50 Ultra CE`, state + room + active feature badge such as `MopExtend`, `SideReach`, or `Carpet Boost · 10.5mm Lift`, plus cleaned `%` & `m²`).
  - Top-right: Permanent `100%` battery indicator + collapsible live **2D LiDAR Mini-Map**.
  - Bottom-center: 5 camera view buttons (`1`–`5`), primary `[Start] [Pause] [Home]` buttons, plus compact `[Reset Mess]`, `[1×/2×/4× Speed]`, `[LiDAR Rays]`, and `[Mute/Sound]` toggles.
  - Optional gentle Web Audio soundscape (subtle low-pass vacuum hum + soft chime on Start/Pause/Home, unlocked on user click, muteable anytime).

## 6. What Is Left to the Builder

- Exact module file names, TypeScript interface decomposition, and Vite/Vitest config details.
- Exact tuning of camera spring damping coefficients, particle count (`~600–900`), wet-trail fade duration (`~18–25 s`), and procedural texture color nuances, provided visual quality is photorealistic, smooth at 60 FPS, and meets all constraints above.
- Exact A\* heuristic tie-breaking and path-smoothing tolerances, provided unit tests verify zero wall/obstacle clipping, reliable docking from any room, carpet mop-lift, edge arm extension, pause/resume fidelity, and battery locked at `100%`.
