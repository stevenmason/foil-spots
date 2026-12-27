# Pocket Carve: Foil Paradise

3D foiling game with real lift, drag and stall on moving Gerstner
swell that arrives in sets with lulls, standing up steep over a reef break.
Choose a surf / mid / glide foil, dock-start in the lagoon or drop in
outside the reef peak, pump in rhythm, carve the pocket, link waves.

Converted from the Muse Space prototype (`3d-foiling-physics-prototype`,
v10) into Vite + TypeScript + Three.js modules, hosted under Foil Spots
at `/game/` (27 Dec 2026). It is a separate Vite entry/bundle from the
main app — Three.js is only downloaded when `/game/` is visited. Gameplay
code was extracted section-by-section from the exported single file
without retuning; the CPU wave maths and GPU shader still use identical
parameters, so the physics rides the same swell you see.

## Run

From the repo root (one package.json for app + game):

```sh
npm install
npm run dev      # local dev server; game at /game/
npm test         # app + game unit tests
npm run lint
npm run build    # typechecks both, builds dist/ + dist/game/
npm run preview  # serve the production build
```

## Controls

- **Joystick** (left thumb): sideways to carve, up to climb, down to drop.
  Toggle 🕹️ for ◀ ▶ ▲ ▼ buttons instead.
- **PUMP** button / Space: tap in rhythm with the beat ring.
- **Finger drag** on the scene: swivel / look around the camera.
- **Camera**: Chase / Board / Eyes segmented control, or `C` to cycle.
- Keyboard: A/D or ◀ ▶ carve, W/S or ▲ ▼ pitch, Space pump, R restart,
  P/Esc pause, 1–3 choose foil in the menu.

## Layout

| Path | What |
| --- | --- |
| `game/src/config.ts` | Foil definitions, physical constants |
| `game/src/waves.ts` | Gerstner swell, set/lull envelope, bomb sets, reef shoaling, CPU sampling |
| `game/src/physics.ts` | Lift/drag/stall, pumping, carving, crash checks (120 Hz) |
| `game/src/scoring.ts` | Run scoring: time/distance, style events, combo, banking |
| `game/src/difficulty.ts` | Difficulty scaling: progression + run pressure → stamina/stall/combo/income factors |
| `game/src/progress.ts` | Points currency, upgrade levels/tradeoffs, lifetime stats |
| `game/src/state.ts` | Game state, shared helpers |
| `game/src/input.ts` | Joystick, hold buttons, camera swivel, keyboard |
| `game/src/run-control.ts` | Start/menu/pause flow |
| `game/src/audio.ts` | Synthesised wind/pump/splash audio |
| `game/src/areas.ts` | Rideable areas: zones, weights, terrain, gates, wind |
| `game/src/islands.ts` | Discoverable islands, docks, compass |
| `game/src/pose.ts` | Procedural rider pose maths (two-bone IK, pure) |
| `game/src/suits.ts` | Wetsuit colourways |
| `game/src/render/` | Scene, ocean shader, scenery, rider, spray, camera |
| `game/src/ui/` | Menu, HUD, camera controls |
| `game/src/main.ts` | Game loop, adaptive quality, debug handle (`window.__foil`) |
| `game/tests/` | Unit tests for the pure wave/config maths |

## Notes

- No backend, no accounts; nothing is saved server-side.
- Adaptive quality steps pixel ratio (then water detail) down if a phone
  cannot hold frame rate while riding, protecting feel before looks.
- Scoring/upgrades (task 1, 27 Dec 2026): points for time, distance,
  waves linked, pocket carves, big turns, air, perfect pumps, stall
  saves and top-speed tiers, style combo multiplier to x2.6, banked
  into a persistent currency. Speed/glide/turn upgrade tracks (5 levels,
  150–1400 pts) each carry a physical tradeoff. Lifetime stats and run
  summary in the menu/crash card.
- Rider (task 3, 27 Dec 2026): articulated procedural model (no external
  assets) — tapered limbs with joint spheres, elliptical vest torso,
  head with cap/sunglasses, hands and booties, posed by two-bone IK in
  `pose.ts` so limb lengths never stretch. Poses for pump dip/drive,
  carving (lean + inside-hand reach), air, stall shudder/windmill,
  menu idle and crash flail (cap comes off). Six wetsuit colourways in
  the menu, persisted; Eyes camera hides head/torso/arms, keeping
  legs, feet and board as the body reference. Normal carves
  counter-lean (mass over the board); only big committed carves
  throw the body into the turn.
- Areas (task 4, 27 Dec 2026): Storm Island full area (massive steep
  storm swell via an area-masked wave component, dark sky/fog, rain,
  lightning/thunder, gust wind push, points ×2.2), Sunset Reef west
  (bigger steeper faces, golden-hour light, ×1.5), Harbour Downwind
  south-east (wind bumps travelling downwind, steady wind push,
  downwind-distance bonuses, ×1.3; wind field exposed for the later
  parawing task) and Lake Pump Course south (flat water in a hill
  ring, dock start, six buoy gates in order). Areas are radial zones
  whose weights drive wave amp/steep, weather, scoring and discovery
  from one field — CPU and GPU maths identical. Sunset/harbour/lake
  are discovered by riding in (+400 pts, start unlocked, persisted);
  storm unlocks with its island. Compass points at the nearest
  undiscovered island or area; menu Areas list + map dots; HUD area
  tag shows name/multiplier. The home reef/lagoon wave factor is now
  local to home (it previously flattened the whole northern ocean).
- Difficulty scaling: one smooth pressure value from islands (48%),
  ride-in areas (17%) and total upgrade levels (35%), plus within-run
  endurance (time after a 40 s grace + log run score). Fresh riders
  get cheaper pumps, faster regen, longer stall grace/combo window
  and richer income than the old flat tuning; a maxed rider on a long
  high-scoring run is squeezed on all of them (combo 8.6 s → 5.2 s,
  stall grace 0.72/1.18 s → 0.38/0.70 s). One island/level moves any
  factor <4%/<2% — no cliffs. Upgrade costs steepen after level 1
  (total 25,000 → 32,300; first levels unchanged), stamina/glide
  compounding trimmed, storm faces bigger/steeper/faster, Paradise
  slightly bigger but ×1.8 → ×1.65 so it stays a reward, not a farm.
  Gear remains exactly one motor boost + one parawing deploy per run.
  Menu Upgrades tab labels the current challenge in plain words.
- Ghost/leaderboard/settings/tutorial/music/wildlife (tasks 7–8):
  local top-10 leaderboard, best-run ghost per start, settings
  (music/SFX volume, graphics Auto/High/Battery, haptics), guided
  first ride, generated music, fish schools and a rare shark.
  Menu is tabbed (Ride / Upgrades / Explore / More) on design
  tokens, with sticky header and Start footer.
