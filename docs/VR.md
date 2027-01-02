# Experimental WebXR VR

> **Status: Experimental — not tried on a real headset.**
> Every VR feature, comfort setting, and stereo preset in LifeSim is verified against our clean-room WebXR emulator (`apps/web/src/lib/vr/xr-emulator.ts`) in Vitest and headless Playwright. Real headset tuning notes and a hardware QA checklist are included below for contributors with WebXR hardware.

## Module map

All VR modules live in `apps/web/src/lib/vr/` with **zero new npm dependencies** and **zero per-frame cost when VR is inactive**:

| File | Responsibility |
| --- | --- |
| `xr-types.ts` | Clean-room WebXR interfaces (`XRSessionLike`, `XRFrameLike`, `VRControllerState`, `VRHudSnapshot`) and `VR_EXPERIMENTAL_NOTICE`. |
| `vr-settings.ts` | Browser-persisted preferences (`localStorage` key `'lifesim.vr.v1'`; saves, replays, and RNG untouched): locomotion, turn mode, snap angle, comfort vignette, seated/standing height calibration, stereo perf mode, HUD hand. |
| `vr-perf.ts` | Stereo 72+ Hz performance preset (`VR_72HZ_PROFILE`, foveation cap via `renderer.xr.setFoveation(0.6)`, pixel-ratio cap) with clean desktop `restore()`. |
| `vr-session.ts` | `checkVRSupport()`, `VRSessionManager` (enter/exit, `local-floor` ref space, `end` cleanup), head pose and EMA-smoothed controller pose/velocity extraction. |
| `vr-locomotion.ts` | Pure-TS comfort locomotion: parabolic teleport arc with blocked-wall rejection, smooth left-stick walk rotated by head yaw, snap turn (hysteresis) & smooth turn, dynamic comfort vignette alpha. |
| `vr-comfort-visuals.ts` | Pre-allocated Three.js teleport arc `Line`, target ring, comfort vignette `ShaderMaterial`, and left/right controller hand indicators + pointer rays. Hidden when VR is inactive. |
| `vr-hands.ts` | Two-hand bridge into Step 4 physics (`hands-on.ts`, `thing-physics.ts`, `room-pushing.ts`, `fallen-pieces.ts`, `hand-body.ts` IK): grab, carry, velocity throw, open-hand swipe shove, two-handed heavy furniture lift, push-over tipping, and clean release on exit. |
| `vr-hud.ts` | Minimal diegetic wrist/floating world-space `CanvasTexture` HUD (`512×320` repainted only on state change) with ray UV hit-testing for comfort toggles & Exit VR. |
| `xr-emulator.ts` | Clean-room, zero-dependency WebXR emulator (`createMockXRSystem` + `MOCK_XR_INIT_SCRIPT`) for unit tests and Playwright E2E. |

UI integration lives in:
- `apps/web/src/components/WorldStage3D.svelte` — **Camera & Display → VR (Experimental)** toggle (disabled with a clear reason when WebXR is unavailable) and `xrLoop` wired into Three.js `renderer.setAnimationLoop`.
- `apps/web/src/components/DisplaySettings.svelte` — collapsible **VR (Experimental — not tried on a real headset)** preferences panel.

## Comfort & locomotion settings

- **Locomotion:** `Both` (default), `Teleport Arc only`, or `Smooth Thumbstick Walk only`.
- **Turning:** `Snap Turn` (default, 15° / 30° / 45° / 60°) or `Smooth Turn` (30–180°/s).
- **Comfort vignette:** `Light` (default), `Strong`, or `Off` — smoothly dims peripheral vision during continuous motion/turns and pulses briefly on snap-turn/teleport.
- **Play style & height offset:** `Standing` or `Seated` (`+0.38 m` eye boost), plus `-0.60 m .. +0.60 m` fine calibration.
- **HUD placement:** `Left wrist` (default), `Right wrist`, or `Floating chest-level`.

## Stereo 72+ Hz performance budget

Target frame budget at **72 Hz**: **`<= 13.8 ms`** total (aim **`<= 10 ms`** typical). At **90 Hz**: **`<= 11.1 ms`**.

Default `auto-72hz` profile:
- `maxDpr: 1.0`, foveation `0.6` (when runtime supports `setFoveation`)
- `drawRangeM: 44`, `lodNearM: 10`, `meshDetail: 'low'`, `groundCover: 'off'`
- `shadowQuality: 'low'` (`512×512`, `shadowCadence: '15'`)
- `maxPeople: 8`, `npcLod: 'aggressive'`, `weatherScale: 0.4`

## Controller grip, throw & furniture tuning

Constants in `apps/web/src/lib/vr/vr-hands.ts`:
- `GRIP_ON = 0.65`, `GRIP_OFF = 0.35` (trigger/grip hysteresis)
- `NEAR_GRAB_M = 0.36` (direct hand proximity radius before ray fallback)
- `THROW_MIN_MPS = 1.2` (minimum EMA hand speed to release with throw velocity; clamped via `Hands.clampReleaseVelocity` against character strength & weight)
- `SWIPE_SHOVE_MPS = 1.4` (open-hand knock speed)
- `TWO_HAND_LIFT_M = 0.12` (average vertical hand rise when both hands grip furniture)
- `FURNITURE_TIP_MPS = 1.1` (forward shove speed to tip held furniture into `fallen-pieces.ts`)

## Testing without a headset

```bash
npx vitest run apps/web/test/vr.test.ts
npx playwright test e2e/vr.spec.ts
```

## Real-hardware QA checklist (for headset contributors)

- [ ] Browser detection: verify **Enter VR (Experimental)** enables on Quest Browser / PCVR Chrome+Edge+SteamVR/OpenXR.
- [ ] Stereo alignment & scale: check IPD, floor height (`local-floor`), room scale against hands, and verify seated `+0.38 m` offset feels natural.
- [ ] Frame timing: record actual headset FPS & frame time in `riverside.flat`, open street (Linden City), and crowded café on `auto-72hz` vs `balanced`.
- [ ] Controller mappings: verify `grip` / `squeeze` / `trigger` / thumbstick axis indices (`axes[2..3]` vs `axes[0..1]`) across Quest Touch, Valve Index, and PSVR2/WMR profiles.
- [ ] Physics feel: grab mug from table, carry across room, throw gently vs hard (check glass shatter + raised shards above coffee puddle), swipe small clutter with open hand, push/lift/tip bookcase with two hands.
- [ ] Comfort & HUD readability: verify wrist HUD font clarity, ray hit-testing accuracy, vignette smoothness, snap-turn angle, and teleport arc collision on walls/stairs.
- [ ] Clean exit: exit via wrist HUD **Exit VR** and via headset system menu; confirm desktop camera, DPR, shadows, and `requestAnimationFrame` resume with zero errors.
- [ ] Once verified on real hardware, remove or soften the "not tried on a real headset" caveat in `xr-types.ts`, `docs/VR.md`, and `CHANGELOG.md`.
