# Studio 6X · Surface and motion audit

## Hands and knees

Choose Balanced Default and Soft Anime Cel. In Pair, start the preview and choose Side by side. Leave both permissions off. Turn A by 90 degrees, move the actors apart and change A from Idle to All fours. Watch the knees, fingers and toes from the side. The trunk should turn over the hips and both hands should stay put as the chest expands. Return to Idle and check the fingers clear the stage before the arms swing back.

Repeat with boots, short arms, canine paws and an angel. Also check the raised support separately. Its wrists should still follow the prop. An explicit hand target should keep control of that hand.

## Foot contact and recovery

In Studio, choose Balanced Default and Soft Anime Cel. Compare Equine, Canine and Avian in profile, then watch Walk from three quarters. Check the planted foot through the change of support. During Run and Jog both feet can leave the ground. Check the front hem above the heel in Studio Stand and the base of the hoof as the knee bends.

For Angel, compare Lying and Sleeping from the side and above. The back should settle near horizontal with the mantle on the stage. Check both wings from above. Change to Idle and Seated to inspect recovery. A deliberate switch to a directed inspection pose retains the faster inspection response.

Run `node_modules/.bin/vitest run apps/web/test/foot-support.test.ts apps/web/test/anatomy-animation.test.ts --maxWorkers=1` from the repository root. The fixtures check transformed stages, flight, cuff boundary geometry, sleep and recovery, and the 120 Hz couch transition. The contact test covers vertical height. It does not measure horizontal slip.

## 7C.5 · Coats, cuffs and bag transfer

Use the Base workspace with its dependencies installed. The scripts take named, synthetic adult profiles. They do not load a saved character. Run each command separately, capturing standard output and standard error. Standard output contains one JSON record per observation.

```sh
node --import tsx scripts/rig-coat-audit.mjs --verify
node --import tsx scripts/rig-coat-audit.mjs --cuffs --verify
node --import tsx scripts/rig-coat-audit.mjs --cycles --verify
node --import tsx scripts/rig-coat-audit.mjs --adjust --verify
node --import tsx scripts/rig-coat-audit.mjs --lift
node --import tsx scripts/rig-hand-audit.mjs return --grid=arms --verify
node --import tsx scripts/rig-hand-audit.mjs return --grid=coats --verify
node --import tsx scripts/rig-hand-audit.mjs return --grid=coats --dense --verify
node --import tsx scripts/rig-lift-audit.mjs --steps=99 --verify
```

The first five commands select the same band on the welded reference body from 0.94 to 1.438 m. Include a triangle if any of its source vertices belongs to that band. Each observation examines 8,230 original body faces, of which 5,410 are drawn, and 7,096 garment faces. The mixed count includes covered skin. The exposed subset requires a drawn triangle on both sides, even if it would be obscured from a particular camera. These are triangle pairs, not penetration depth or the number of disconnected contact patches. Inward faces, narrow triangles and zero-area triangles are separate checks. A negative corner normal is a lighting warning.

| Selection | Per build | All 21 builds | Exercise |
| --- | ---: | ---: | --- |
| Default | 84 | 1,764 | Twelve key samples in each of seven configurations |
| `--cuffs` | 336 | 7,056 | Left and right rolls of 35/0, 0/70, 70/35 and 100/100 |
| `--cycles` | 3,493 | 73,353 | Bind plus two full cycles of standing, sitting, squatting, reaching, walking and recovery |
| `--adjust` | 500 | 10,500 | Slide the zipper from 0 to 100% and back on both zippered cuts |
| `--lift` | 1,330 | 27,930 | Both hands, 44 steps up, six held, 44 back and one starting frame |

The configurations are a blazer and jackets and parkas at 0, 55 and 100% open. Append `varied`, `rounded`, `arms` or `compactHand` to any coat command for a smaller reproduction. Some poses repeat within each cycle. Compare records in acquisition order within each profile, cut and side. Use the complete lift matrix to locate any remaining contacts. Add `--verify` to any coat command to require zero crossings, inward faces, narrow triangles and degenerates and to check the face counts. Do not exclude release frames.

Check the compact profile with small hands as a separate case. Pay attention to the left elbow on frames 16 and 17 of the lift in a jacket and parka. On the right side, check frame 78 of the return with the front closed. Inspect the outer sleeve against its lining as well as the skin. The eased inner panel follows most of the change in the upper arm contour. Using the whole change here can pull its edge through the arm on the way up.

The offline intersection diagnostic keeps the vertical sweep and strict edge test. Large inputs use columns along the horizontal axis to avoid scanning triangles across the body. Each pair is tested only in its first common column. Examples follow the same vertical order, even at a tie. Small or crowded inputs can use a single sweep. The index changes no renderer setting or geometry. Use `apps/web/test/mesh-quality.test.ts` to exercise indexed and nonindexed meshes, long triangles, shared boundaries and limited example counts.

The hand audit counts fully closed moving grips independently from the existing pause and placement checks. The transfer subset starts once the carry weight is positive. Check the gap to the centreline of the handle and the strap against the hand, buckles and case. The separate lift audit covers the webbing, rails and hardware in its own fixture set. Neither probe replaces the other.

## 7C.4 · Head boundary and clavicle

Run from Base with workspace dependencies installed. Add profile names after the flags for a smaller reproduction.

```sh
node --import tsx scripts/rig-collar-audit.mjs --grid --verify > collar.jsonl
node --import tsx scripts/rig-collar-audit.mjs --cycles --verify > neck-motion.jsonl
node --import tsx scripts/rig-lift-audit.mjs --steps=44 --verify > lift.jsonl
```

The shirt mask previously removed the torso face adjacent to 26 of 52 neck edges on a standard clothed body with six of the seven cuts. Coincident positions alone missed this hole. Count the drawn triangles touching each border edge. Compare posed positions, skin weights and shading normals across the 56 head-to-body pairs. Group the 29 same-surface head UV pairs for shading. Preserve the 38 intentional material boundaries at the lip lining. A split exceeds 0.01°. A new expression or speech update must retain the shared normals.

For each triangle with at least one source in the reference strip (Y 1.300–1.438 m and absolute X up to 0.190 m), include the head, complete original torso, jacket lining, top and any visible undershirt. Keep masked torso faces in the main total and classify exposed mixed crossings separately. The exposed count measures drawn faces and does not account for camera occlusion. This complements the existing larger arm and trunk sweep.

Over 16 profiles × seven tops × both hands × 95 steps (21,280 samples), the 7C.3 and 7C.4 runs gave the following results.

| Collar strip | 7C.3 | 7C.4 |
|---|---:|---:|
| Samples with a crossing, fold or sliver | 4,362 | 0 |
| Skin pairs | 148 | 0 |
| Garment pairs | 18,010 | 0 |
| Mixed pairs including hidden skin | 77,763 | 0 |
| Exposed subset | 29,536 | 0 |
| Inward faces | 11,335 | 0 |
| Shape quality under 0.06 | 503 | 0 |
| Vertices with any adjacent normal dot below 0.3 | 80,138 | 27,489 |

The last row counts distinct vertices per sample and includes corners on creases. Of the remaining warnings, 27,140 occur in blazer samples. Inspect the front panel below this band as well. A positive face-average dot does not guarantee smooth highlights or clearance outside the band. Two cycles of the usual ten motion fixtures contribute another 4,990 observations. These retain zero crossings and zero folds in this band, with complete joins. The diagnostics run outside playback.

## 7C.3 · Separating grip, release and sleeve contact

Repeat the commands under 7B. The same sample counts, loaded interval, triangle predicate and earlier limits still apply. For a quick start, run these in Base.

```sh
node_modules/.bin/vitest run apps/web/test/studio-{band-grip,strap-motion,strap}.test.ts
node --import tsx scripts/rig-hand-audit.mjs loop tote messenger --reach --dense --support=0.8 --verify
node --import tsx scripts/rig-lift-audit.mjs --steps=63 --verify
```

- `placedMixed` covers the whole placement leg, including the unsupported part of withdrawal. `held` counts the pause at the end of the lift. `mixed` includes all hand and strap crossings, including entry and return to the shoulder. `mixedFrames` counts affected samples.
- The independent strap probe measures the centre of each rectangular ring between opposite corners. Compare `lengthPct` with this profile's fitted shoulder arc. `shortPct` and `longPct` give the extremes for individual intervals. They include sliding and collapse. Do not interpret them as cloth strain. A folded-face warning tests shading orientation, not a geometric intersection. `bandFolds` and `bandSlivers` inspect all 320 triangles of the loop.
- In the lift probe, `webbing` counts strict pairs against the fitted upper shell. `covered` in each lift record gives station, triangle in the station, shell triangle and leading bone. `rail` keeps the original four edge probes and `solid` keeps the case volumes. A small patch can pass through a face between two rails. Tangencies, coplanar faces and time between samples remain outside the strict test.

## 7C.1 · Fold and sliver locations

Run from Base with the paired workspace dependencies in place.

```sh
node --import tsx scripts/rig-fold-audit.mjs --verify
node --import tsx scripts/rig-fold-audit.mjs --cycles --verify
node --import tsx scripts/rig-fold-audit.mjs --cycles mixed compact wide fit arms
```

The short scan has 120 observations. The full scan has 4,990, including the bind pose and two uninterrupted 249-step cycles on each of ten builds. Each output line records profile, pose, step, cycle and measurements by region. Names after the options select individual profiles. Keep the full set for regressions.

- Include the covered central crease on the body and all triangles of each present upper, pelvis, thigh and shin panel. This is a selected-region test. It does not measure the entire body or a custom cut unless that cut participates in the fixture.
- A negative dot product between a face normal and the mean vertex normal warns of a fold. The normalized triangle quality cutoff for slivers remains 0.06. A face at or below 0.000005 square millimetres counts as degenerate here. A normal mismatch at one corner is reported separately. It need not imply a folded face.
- `foldProbe(rig, torso)` in `scripts/rig-fold-probe.mjs` returns a sampling function. Update the rig, matrices and skeleton before sampling. Pass `false` and an empty array to collect world-space triangle corners, or omit the array to keep only the numeric report. Bind again after rebuilding the outfit. Face numbers refer to the selected index list, starting at zero. The geometry is synthetic. No save or account data is needed.
- Use the same pose and step when checking a failure against the bend, pressure, foot or underarm reports. Keep looking at the clothed silhouette. A fold can be hidden by clothing and a sharp natural crease can disagree with a smoothed normal.

## 7C · Toe shape, ankle clearance and footwear

From Base with the locked workspace installed, run

```sh
node --import tsx scripts/rig-toe-audit.mjs --verify
node --import tsx scripts/rig-toe-audit.mjs --extended --verify
node --import tsx scripts/rig-foot-audit.mjs --verify
node --import tsx scripts/rig-foot-audit.mjs --cycles --verify
node --import tsx scripts/rig-foot-audit.mjs --grid --verify
node --import tsx scripts/rig-foot-audit.mjs --grid --cycles --verify
```

The first two commands measure the full welded foot surface, including toes hidden by footwear. The default tests five combinations of age, height and foot size across 17 frame values. The extended set tests 30 combinations at those same 17 values. Both reject crossings, reversed faces, slivers and edges shorter than 0.4 mm. Normal mismatch counts remain visible in the output.

The movement checks use the existing triangle probe up to 42% of shin length above the ankle, including the full skin, shoe and lower trouser panel in that band. The exposed subset is included in mixed crossings. The default ten profiles cover 12 observations each. The grid uses five footwear choices across ten fits. Add `--cycles` for the bind pose and all 498 updates through two cycles. To replay a single fit, append a name such as `boots0` with `--grid`. Counts are face pairs per sampled observation. Review sharp folds and shading separately with `scripts/rig-surface-audit.mjs`.

Run the separate pose, pressure, hand, gait and garment checks below as well. Use one run at a time for wall-clock measurements.

## 7B · Lift, support and release

Run these commands in Base with the locked workspace dependencies. Use a separate run for timing. Only fixed, clothed adult fixtures are read. Store standard output as JSON Lines and standard error separately to retain the totals and any failures.

```sh
for n in 31 44 63 99 119 145; do
  node --import tsx scripts/rig-lift-audit.mjs --steps=$n --verify
done
for grid in 80 100 120 arms; do
  node --import tsx scripts/rig-hand-audit.mjs return --grid=$grid --verify
done
for group in '' '--reach'; do
  node --import tsx scripts/rig-hand-audit.mjs static flow sweep $group --verify
  for rate in '' '--dense'; do
    node --import tsx scripts/rig-hand-audit.mjs return tote messenger $group $rate --verify
    for height in 0 0.7 0.8 1; do
      node --import tsx scripts/rig-hand-audit.mjs loop tote messenger --support=$height $group $rate --verify
    done
  done
done
```

The lift study uses all original upper-body triangles, including covered skin. It separately counts skin pairs, fabric pairs, all mixed pairs and mixed pairs involving visible skin. Rails are the four long edges of the flexible strap. Solid tests cover the case and buckles. A rail test cannot detect every intersection with a strap face. The elbow trace records posed travel and temporary inverse displacement in the bind buffer separately. Large inverse displacement and actual surface travel have different meanings.

The hand study also checks the triangle surfaces of the hand, band and rigid pieces. The six held steps are included. Grip distance during placement covers the loaded part through 60% of the placement leg. Crossings continue to be counted through release and withdrawal. `--dense` uses 99 steps on each leg instead of 44. `--reach` repeats the study with opposite arm proportions on both sides. The three numeric grids each cover twelve height and build combinations at one hand size. `--grid=arms` covers twenty arm and hand combinations. Compare each grid at the same step count and against the same return motion.

For the 7A to 7B comparison, run the new diagnostic scripts in both source trees. Omit `--verify` for the earlier build if collecting known failures. Keep a failed verification log with the measurements. A passing sample can still have contact during threading, hidden skin inside a garment or intersecting fabric. Check the visual result at ordinary speed as well as one frame at a time.

## 7A · Sleeve, hand and pressure checks

Use the same high-detail clothed fixtures, dependency lock and JS runtime on both revisions. Run from Base, separately from timing tests. Supplying a fixture name after the flags narrows a diagnostic run. Omit the name for the whole matrix. Redirect standard output to JSON Lines for comparison.

```sh
node --import tsx scripts/rig-underarm-audit.mjs --cycles --verify
node --import tsx scripts/rig-swing-audit.mjs --cycles --verify
node --import tsx scripts/rig-bend-audit.mjs --cycles --verify
node --import tsx scripts/rig-pressure-audit.mjs --cycles --verify
```

The two body bands share the original bend probe and strict triangle crossing predicate. Both include covered faces. Compare the number of sampled triangles as well as crossing pairs. The hand pass checks fingers and palms against other surfaces, separately from the hand and strap audit. Review elbow angles, wrist paths, relaxed posture, gripping and release at normal speed and in single steps. A zero crossing count alone can hide an excessively wide swing.

The pressure run uses a 14 mm radius, a 7 mm press and a sliding hold with a wider pad on five sites in standing and sitting fixtures. It includes the unloaded sample, two cycles, recovery and a neighbourhood selected on the rest surface. Compare exposed and covered centres, panel travel, skin, panel and mixed crossings and residual displacement. Check selection membership when an edit moves a boundary. A contact tint under a fully masked panel is now expected. The 6Z.1 observation below describes the earlier renderer. Repeat the fingerprint check within each revision. Expect changes between 6Z.1 and 7A in paint, positions and contact buffers.

These probes test strict triangle crossings on sampled frames. They do not detect every touch, near miss, inverted face or collision between frames. Retain the separate normal, stretch, hold and continuity checks.

## 6Z.1 · Compare buffers through a rebuild

Run `node --import tsx scripts/rig-buffer-audit.mjs --repeat` from the Base root. Optional trailing profile names select fixtures. The comparison uses the same ten clothed adults as the bend audit. Each fixture applies two synthetic presses, checks the exposed sample and releases both after the first settled pose. No local character data is read. A covered sample can move without producing a contact tint when all adjacent faces have been culled. Check covered tissue separately.

Save standard output on each revision and compare the two files with `cmp`. To test an earlier version without this script, copy the audit and its `rig-audit-fixture.mjs` into the earlier recovery copy. Use the same runtime and locked dependencies for both. Repeated builds within a run must agree. SHA-256 covers ordered scene transforms, draw ranges, mesh index and attributes, all morph buffers, influences and inverse bind matrices. Every mesh occurrence counts, including outlines. The reported bytes describe input to the digest. Shared buffers can be counted more than once. These are neither GPU allocations nor a cross-platform reference for all JS math libraries.

The disposal test observes which attributes are present when geometry emits its dispose event. In an instrumented WebGL run, compare created and explicitly deleted buffers after each rig retires and after closing the view. Keep timing runs separate from resource instrumentation. An outstanding buffer count measures API bookkeeping. It cannot measure physical GPU memory or garbage collection.

## 6Z · Hip, knee and panel audit

From the Base root, run either command with the normal workspace dependencies. The full run is CPU intensive. Run time-sensitive tests separately.

```sh
node --import tsx scripts/rig-bend-audit.mjs --verify
node --import tsx scripts/rig-bend-audit.mjs --cycles --verify
```

Append profile names such as `compact long mixed` to reproduce a subset. Omit `--verify` when collecting a diagnostic report from a version known to fail. Redirect standard output to a JSON Lines file. Failure details go to standard error. The surface and bend scripts share the same ten clothed adult fixtures, high detail, camera distance, warm-up and clip order in `scripts/rig-audit-fixture.mjs`.

| Run | Scope per profile | Total |
|---|---|---:|
| Default | Bind and the same eleven posed samples as the surface audit | 120 |
| Cycles | Bind once and two continuous passes through 249 updates at 60 Hz | 4,990 |

Each pass holds standing, the seat, the deep squat, rising and reaching for 34 updates each, walks for 45, then returns to standing for 34. There is no reset between passes. Use `name`, `sample`, `cycle`, `pose` and `step` to identify a failure, including either return to standing.

**Crossings.** The band extends from 40% of the fitted thigh length above the hip to 40% of the fitted shin length below the knee. Keep every triangle touching the band in bind height. Include original skin even under clothing, plus the fitted lower panels. Lowered hands in this band stay in the check. `skin`, `cloth` and `mixed` partition strict triangle crossings. `visible` is the subset of mixed pairs whose skin face is in the rendered index. It does not test camera visibility. The knee subset includes pairs with either face below the thigh midpoint. Counts use all pairs without a cap. Verification requires zero in all three groups.

**Thickness.** A ray runs through each hinge on the depth axis halfway between the posed thigh and shin rotations. The center ray and four offset rays retain all distinct skin and cloth intersections in millimetres. A center with exactly two skin hits produces a depth ratio to the same side at bind. Other hit counts yield `null`. Each side must retain 60% to 115% of rest depth and at least 85% when seated at step 34. The absolute heights of both underlying soles must then be within 10 mm of the floor. Depth measures a section. It cannot establish volume conservation on its own. Check the crossing counts, the nearby rays and the visible silhouette together.

For the tested sequence, the settled seated median was 90.7% of bind across 20 knees in the short run. The deep squat median was 66.1%. All 4,990 records passed on the reference fixtures. A flagged orientation or extreme edge ratio in the separate surface audit can remain even when no triangle pairs cross. Other garments, additive deformations and high-speed contacts need independent checks.

## 6Y.2 · Hands, wrists and straps

Run `node --import tsx scripts/rig-hand-audit.mjs --verify` in Base. With no mode it measures all seven runs. Add one or more of `static flow sweep loop return tote messenger` for a focused check. Omit `--verify` to collect a comparative report on an earlier checkout. Standard output contains JSON Lines and standard error carries totals. No editor state, profile labels from a save or private identifiers are read.

| Mode | Observations | Coverage |
|---|---:|---|
| static | 80 | Ten poses on four adult builds and both hands after 30 updates each |
| flow | 3,600 | Fifteen consecutive poses including return to relaxed, every 60 Hz step |
| sweep | 1,440 | Ten poses, six curl settings and three spread settings |
| loop | 376 | Compact tote, lift, hold and place on an 80 cm support |
| return | 376 | Same tote, reverse to the shoulder |
| tote, messenger | 376 each | Standard inventory profiles, lift and return |

The inspector uses every triangle wholly inside the vertices carrying any positive wrist or digit weight. The current skin has 1,685 such vertices and 3,347 indexed triangles per hand. The script verifies the coverage. In bag mode it uses the bearing hand and appends every triangle of the actual rendered loop, including the first and last segments. The rigid case is outside this count. Joint and strap measurements are local to the actor. Tip landmarks average six terminal samples, expressed in a mirrored wrist frame and rounded to millimetres. A difference at one landmark need not imply a collision.

`cross` counts pairs within the hand, `loop` within the strap, `mixed` across the two surfaces and `folded` counts hand faces opposed to their own skinned normals. The held portion of a bag action must also be free of mixed pairs. Reach and release still have mixed pairs. Check their per-frame reports and the separate rail-to-sleeve tests before evaluating a change. The audit also retains sliver and shading warnings.

Run `node --import tsx scripts/rig-surface-audit.mjs` from Base. Supply one or more fixture names for a focused run, for example `standard compact mixed arms`. The audit constructs ten fixed, clothed adults without reading an editor document or a save. It writes one JSON object per observation. For a reproducible stress run alongside this, use `node --import tsx scripts/body-sweep.mjs 1000 1831 <empty-output-directory>`.

## Measurements

Each build has a bind sample, then eleven posed samples at 60 simulation steps per second. They cover standing, sitting, three points on the way into a deep squat, two on return, reaching, walking and standing again. The audit uses the rig's current morph targets, skin weights and bone transforms. It evaluates normals as directions. The visible mesh list omits outlines and respects the garment coverage index. It can include covered portions of an active layer, such as a jacket lining. Counts are per mesh and do not indicate how many pixels an observer can see.

`regions` partitions the complete original body index, including the skin hidden by clothing. A triangle belongs to exactly one bind-space band based on the dominant bone and the fitted joints. It stays in that band during movement. A separate head mesh carries the face. These diagnostic bands do not control the rig or identify personal characteristics. Use the region probe on the actual refined mesh for attachment work. Never add up the region counts and visible skin counts as if they represented different bodies.

`meshes` reports actual indexed parts, with output from [the mesh inspector](../apps/web/src/lib/rig3d/mesh-quality.ts). A fold means the face normal points against its mean vertex normal. A shading discontinuity can trigger it without a self-intersection. Thin triangles have quality below 0.06, short edges are under 0.4 mm, and creases exceed 40°. A mismatch counts a vertex with an adjacent face dot below 0.3. The extra `edgeRatio` entries are the smallest, first percentile, 99th percentile and largest ratios of posed to bind edge length. Zero-length rest edges are counted separately. Surface area below the near-zero cutoff is also reported. Compare like poses and builds. Repeated flags can refer to the same triangle. The checks reject nonfinite data and incomplete samples. Fold counts are reported to guide work alongside visual checks.

## Review by region

| Region | Geometry and controls | What to verify |
|---|---|---|
| Pelvis and lower midline | Hip width and depth, upper leg length and coverage meet here. One mesh spans both legs. | The largest edge extensions occur during seat entry. Follow the centerline, the front seam and the groin around the first squat frames. A fitted garment must follow the same support as the underlying body. |
| Outer hips and seat | Width, build, thigh balance, glute springs and cleft correctives share the pelvic weights. | Inspect the seated silhouette, the rear crease under side light, the compressed front hip and the transition to the waistband. Check restoration through repeated bends. |
| Inner thighs | Thigh size, independent side balance and local spring bones can compete at narrow spacing. | Test mixed and compact, then mirror the balance. Check support through adduction and crossing against each leg, including the clothed layer. |
| Abdomen and back | Torso length, rib and waist shape, muscle tone, local definition, softness and the belly spring drive the surface. | The baseline bands showed no fold flags. Test breathing and contact independently. Check side compression and seams in long sleeves, a tee and a tank. |
| Ribcage and anterior chest | Chest contour, size and pectoral definition can vary independently. Garment ease and drape change the outer shell. | A sharp normal gradient at the front creates pinches when offset into cloth. Check full, flat and bound profiles from the front and in grazing light. Check rigid and moving layers separately. |
| Shoulders, arms and elbows | Shoulder width and slope, segment lengths, girth and side balance shape the swing. | Thick arms and a narrow frame bring the elbow near the ribs. Check the sleeve edge, the elbow crease, the shoulder cap and hand clearance throughout a reach. |
| Palms and fingers | Hand size, digit chains, pose controls and IK share the wrist. | A recurring distal flag can survive successful hand separation. Inspect curl, thumb clearance, grip, release and finger silhouettes. Projected overlap alone cannot establish contact. |
| Knees and calves | Proportions and rear-knee correctives control flexion. The shin and upper trouser panels meet nearby. | Deep flexion compresses the rear crease and can pinch the cuff. Check that the knee keeps volume and the adjacent panels share a continuous boundary. |
| Feet and toes | Fitted ankle height, foot size, toe bend and gait affect the sole. | A skin offset follows each toe. Check closed shoes, open sandals, the uncovered foot and removal separately. Compare toe-off and return to the support plane. |
| Face, hair and eyes | Head, jaw, chin, eye size, expressions, gaze, hair style, skin palette and material ramps use separate meshes or texture paths. | The audit samples the head and lashes, including intentional sharp edges. Review blinks, expressions, gaze, hair roots, teeth and the neck join visually. The head score cannot establish eyelid contact or strand clearance. |

## Reproducing the 6Y fitted garment checks

Run `node --import tsx scripts/rig-fit-audit.mjs --verify` in Base. The default output is JSON Lines, so a custom tool can compare individual cuts and shapes. Without `--verify` it also works on older checkouts that still show folds.

- Compare a tee, long sleeves, tank, close upper layer and trousers on seven builds at rest. Inspect each single garment for folds, slivers, self-intersections and negative clearance. Clearance here is the signed projection from the source vertex along its skin normal. Two adjacent samples can pass while the cloth between them still touches skin.
- Match the waist, hip and knee at three ease settings on five builds. Test the actual shared source vertices with independent fits. The run checks 45 joins with 2,457 matched vertices.
- Sweep nine frames, five sizes and eight contours through a fixed 65 mm region on each side. Every source triangle touching the region stays in the test, even if the fitted shape would move it outside.

| Fixed measurements | 6W.24 | 6Y |
|---|---:|---:|
| Resting panels with all flagged faces counted | 35 | 35 |
| Folded faces | 474 | 0 |
| Thin triangles | 140 | 0 |
| Intersecting pairs | 2,739 | 0 |
| Negative source clearance samples | 148 | 0 |
| Normal mismatch warnings | 1,415 | 66 |
| Maximum join separation, mm | 0 | 0 |
| Skin folds in the shape sweep | 612 | 0 |
| Tee folds in the shape sweep | 2,032 | 0 |

Repeat the motion audit separately. In 120 observations the front chest band fell from 216 orientation flags to zero, shirts from 3,447 to 147 and shoes from 12,430 to zero. The exposed body index rose from 143 to 147. Coverage changes which skin is rendered, especially at open toes. The full body bands remain the comparison for the underlying skin. Creases on bent trouser panels, finger flexion and the seated pelvis still warrant review.

Preview updates share the full fit's displacement and normal calculation. The rig caches affected triangles and the surrounding smoothing stencil. A different edit updates the old and new footprints so the previous shape can return fully. Contact geometry retains the current rest positions and rebuilds spatial lookups and edge lengths on demand. Exercise both snap-first and press-first interaction after editing. See `live-fit-preview.test.ts` for exact buffer comparisons and the recovery sequence.

## Integration and limits

Use the same build and art style when comparing material roughness, tone, shadows and crease visibility. The audit does not score visual quality, pressure or physical accuracy. Review the shaded result from front, side, rear and three-quarter views and use wireframe and normal views to separate shading artifacts from folds. The expensive CPU probe runs outside playback. Measure rendering in the existing profiler with the probe disabled.

Use the existing skeletal, region, attachment, contact and wardrobe interfaces for extensions. Keep fitted geometry derived from the current palette, including side balance. Pronouns and identity presets do not determine that fit. Preview a public appearance preset before applying it. A geometry change that adds no fields requires no save migration. Test regeneration after import, editing, undo, redo and a round trip through an installation without the extension. Keep diagnostics synthetic. See [the Studio guide](STUDIO.md), [the body API](MODDING-BODY-ANATOMY.md) and [interactive clothing](INTERACTIVE-CLOTHING.md).

## Species lofts and hand framing

Check the Studio Stand pose with the Hands camera in portrait and landscape, then switch between Front, 3/4 and Side. The automatic view uses evaluated wrist and finger sockets. Check both wrists before manually orbiting.

For jointed tails, compare the skinned profile through a full swing from Back and Side. Rings share their seam, and the terminal pole uses one vertex. Open decorative frills need an open boundary. The species-model and studio-camera tests cover the geometry and framing baselines.

## Species and profile checks

Choose a model in Studio under Species / Model Type. Demon, Succubus, Incubus, Kobold, Bovine, Shark, Frog, Mouse, Rat, Raccoon, Bat, Vampire and Werewolf are appearance presets. Body frame stays independent. Explicit head, tail, leg and wing choices can override the defaults. Use the default or automatic feature settings when comparing silhouettes.

Check two body frames, then inspect the portrait from the front, side and three-quarter view. Look for the horn tips, jaw line, pinnae and bridge of the muzzle. Verify caudal fins, ring markings, tail tufts and wing membranes from the rear. Head patterns are bind-space tints. These move with expressions. Solid muzzle and fang attachments track the head, so test lip movement separately.

The effective stance drives both animation and footwear support. An explicit plantigrade stance on a normally digitigrade species returns to a flat foot. The digitigrade hock is part of the evaluated leg before clothing is fitted. Paws, talons and hooves follow toe pivots. Compare shoe support, ankle silhouette, contact with the floor and forefoot clearance during gait.

### Ear, tail and tentacle variants

Deer, Fox, Wolf, Cat and Dog preserve the standard face and jaw. Compare with the separate anthro profiles. Check the antler branches in profile, overlap with long hair, pinned ear lining and the shading across each tail. The head and tail selectors can override their species defaults.

Kraken and Abyssal share the Cecaelia lower body. Test Tentacle Wave, Tentacle Fan and Tentacle Sway in the body loop menu. Compare all six tips from front and above. Check the mantle against the lower edge of the garment.

For the paired greeting, use a clothed adult preview with a tentacle lower body on A. Contact starts off. Confirm that allowing A alone leaves the gesture disabled. With both permissions enabled, select Tentacle greeting. Check the tip gap during the hold and the retreat. Withdraw either permission during a hold, including while paused. Moving the second actor beyond reach should leave a measurable gap. The target is the hand grip socket.

## Ghost, angel and body scale

Choose Ghost in the 3D Character panel. Ghost touch in Pair defaults to Pass through. Check that Pair explains the disabled contact control. With Materialize selected, start with A alone, permit B, then withdraw A while paused. Check the ghost and the other actor separately. Stay solid keeps an opaque silhouette while requiring the same permissions. Check a human immediately afterward to confirm that shading and clothing return to normal. These options concern Pair preview. They have no effect on world navigation.

For Angel, check the halo in front and profile portrait cameras. Run Avian Wing Flap and inspect shoulder attachment from behind. Compare Giant, Dwarf, Gnome and Goblin with the same clothed partner using Side by side. The camera should keep hair and shoes in frame. Handshake and High five use the inside hands for this layout. Reverse horizontal separation and check the opposite pair of hands.
