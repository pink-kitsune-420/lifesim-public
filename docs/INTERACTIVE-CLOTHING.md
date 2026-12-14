# Interactive clothing · Phase 6

## 7C.5 · Layered sleeves and a moving grip

The procedural blazer, jacket and parka share a short inner layer and a split outer panel. They continue to use the same adjustment controller. The new fit is a set of local geometric corrections. There is no cloth time integrator or guarantee of clearance for every combination.

### Fitting order

- Use the existing welded support and body normals. Follow the original arm shape more closely at the lining rim and underside. Preserve the spacing of close rows at the turn of the upper lining.
- Relax only the front of the heavy outer layer. Match closed seam pairs by their body source after smoothing. On the bundled mesh, the shoulder correction changes a diagonal only when the four source vertices and both triangle windings agree.
- Open the two sides using a cached front profile. Let the slide fade onto the sleeve. Shorten a cuff on the forearm side of the bend, starting close to the elbow bisector. Keep the sleeve's original influence near the wrist.
- During dressing, rebuild the requested adjustment from the fitted rest panel before posing the sleeve. A repeated public setter must preserve a paused elbow. Release a live pull before applying an independent edit.
- Apply the existing local pressure transfer last. Each temporary write retains the prior and the written coordinates. Release restores a value only if the patch still owns it. This allows a later sleeve update to survive while other vertices and normals return to their previous values.

### Reaching for a loop

The controller measures shoulder clearance from the fitted seat and bounds travel by the bag dimensions. A relatively long upper arm can reach toward the front of a narrow loop. A long forearm benefits from a higher approach over the sleeve. The case swings outward before the fingers close. The strap takes up some vertical span in response. The loaded elbow can turn about the shoulder-to-wrist line, with wrist compensation to preserve the world-space grip. Guidance eases out as support takes over.

Keep the handle's cross sections in order at the hand and continue the existing curve through the change of support. A width or strap length that works on one skeleton can still cause contact on another. Test the sweep in both directions, including the frames immediately before the fingers close, the loaded hand-off and the first frames after release. The diagnostic measures the handle's centreline arc at rest and in motion. Sampling rings may slide, so local ring spacing does not measure physical textile strain.

Custom cuts still provide their own geometry and should use the public garment and contact hooks. The pattern corrections above depend on a shared source topology. Do not copy the bundled vertex numbers into an independently authored garment.

## 7C.4 · Lifting at the shoulder

Use the existing handling profile, reach solver and dressing controller. A lifting case advances the clavicle through up to 0.175 radians of yaw over the first 86% of lift. The correction follows grip influence and fades as the handle moves out through half its lateral travel. Letting the shoulder relax here avoids pulling on a loop the hand has already cleared. A second wrist solve uses the shoulder already in place. Over-rotation on return eases into a 0.48 radian upper-arm twist limit over a 0.2 radian interval. Rotation around the shoulder-to-elbow axis transfers to the forearm with the opposite local turn. This preserves the wrist and elbow centres and the orientation of the hand at that step.

When adding a fitted top, preserve the source map through UV duplication, edge smoothing and any local remeshing. The default upper fit follows actual skin over the front shoulder and adds up to 2.75 mm there and 6 mm near the throat. The bands taper on the reference body. These allowances protect the collar during a reach. They do not simulate textile stretch. Keep the original head border when masking covered skin. Run the collar and lift audits together after changing the cut, reach or clothing support.

## 7C.3 · Shoulder, hand and support

Keep using the shoulder-bag profile and the shared dressing controller described below. No new registration or per-body timeline is needed. Three local operations share the existing mesh.

1. The sleeve solve seats the case and both anchors. In the approach, `createBandGrip` measures the live strip in the wrist frame. A smooth offset over adjacent rings makes room for the heel of the hand and base of the thumb. The projection fades at both buckles. It spends only the remaining part of the sleeve solver’s 8% allowance over the fitted centreline.
2. Start thumb opposition before the centre seats. Both sides use the axes from `hand-articulation.ts`. The wrist moves below the supported bridge while the fingers retain their fitted lengths. A smaller free span relative to palm length needs a deeper pass. Curl, slip and support use the same phase during placement and reversed pickup. Cancelling or overriding the hand still returns control to the ordinary pose controller.
3. The strap has four corners per station. Use the bisector of the two neighbouring side normals along each corner rail. Area weighting alone lets a wide side dominate the thin return. Only the strip ranges in the existing GPU attributes change.

The allowance in step 1 applies to that projection. The subsequent grip, turn and collapsed resting shape can change the centreline and redistribute stations. These are geometric poses, with no material strain law or friction model. The hand can still overlap the worn strap during entry or return. Independently authored meshes need their own binding if they use a different corner order or section count.

## 7C.1 · How the edge follows the body

A front cuff can slide up the instep if the smoothing pass pulls a row toward its neighbour. On lower leg panels the pass still smooths laterally. Near the top of the foot it now moves much less in height and depth. The influence fades along the shin and around the ankle. The front crease near the hips has a wider flex zone. The centre seam retains up to 0.9 mm per side at reference scale, capped by the source width.

For the built-in upper shell, the collar and armhole blend weights from the adjacent ring once on the reference cut. Only existing occupied joint slots participate. Shoulder and neck motion still come from the skeleton. Later ease or drape edits reuse that binding. A high rear armhole keeps more of its original curve than a free hem. Two known sleeve quads change diagonal only when both original faces and their shared edge match. Independent cuts, split seams and third-party meshes do not have to reproduce those source indices.

Inspect the fit with `node --import tsx scripts/rig-fold-audit.mjs --cycles --verify`. Keep the upper, bend, pressure, hand and shoe crossing checks alongside it. A positive facing score alone cannot establish clearance.

## 7C · Fitting the hem and the shoe

The foot and shoe share a gradual transfer to the toe joint across the forefoot. `fitted-footwear.ts` measures the heel and forefoot, then intersects the calf with a horizontal plane at the collar height. The upper uses the resulting center and radii. Laces and eyelets sample the same triangles and joint weights as the upper. Each sandal strap meets the rim at matching samples. Keep decoration attached in the same space as its supporting triangle when adding a new cut.

The trouser hem uses one fifth of the **change** in ease nearest the ankle. The nominal garment offset is preserved. The full ease returns smoothly between 13% and 43% of shin length above the ankle. The rest of the leg, waistband and top still use their own fit. This is a fitted surface with skeletal weights. There is no independent lace tension or fastener simulation.

Use the foot checks in [the surface audit](STUDIO-SURFACE-AUDIT.md) alongside the bend checks. Test cuffs, straps and open toes on both sides. A triangle crossing, a reversed face and a small visible gap are different problems.

## 7B · One hand, a moving case and a support

Continue to supply a shoulder-bag profile with the hand, case dimensions, strap rise and duration. See the provider example under 6Q. The fitted palm, elbow, wrist and front of the handle now use the same reach calculation. The solver works in the character’s chest frame. A translated floor or a rotated actor does not redefine the grip.

- The forearm and wrist share the roll. The palm approaches the shoulder from above, leaving room for the near buckle.
- The handle starts to turn as it reaches the hand. At a front grip, a cubic segment connects each buckle to the supported part of the loop. Parallel transport moves the width direction around the curve and spreads the remaining twist across its length.
- A supported case shortens its loop while the hand is closed. The fingers open as the case settles. Retraction restores the same unloaded opposition and fan as the gesture controller.
- The sleeve uses the final elbow frame. A hem adjustment only affects the coat body. Distinct sleeve controls retain their existing ownership.

Keep the strap’s closed rectangular sections, winding, buckle rings and order intact when extending the built-in mesh. The front grip depends on that correspondence. Independently authored handle geometry can use its own motion provider. Check both hands, interrupted movement and return to rest. The procedure approximates bending, grip and release. It does not solve fabric tension, grip force or all intermediate collisions.

## 7A · Pressure on fitted panels

The same contact can indent a covered area and move the garment above it. Face culling still hides the covered skin. The response uses the displacement of the original skin vertex in the common bind frame. Inward motion is multiplied by compliance and tangential movement by friction. Both are dimensionless gains in the range 0 to 1. Outward movement can exceed the compliance fraction to help maintain clearance. Coupling is full through a 12 mm gap and falls smoothly to zero at 40 mm. A lifted hem can leave this range.

For a custom flexible panel, keep one **original torso vertex index** per panel vertex as you cut the piece. These are slots in the original torso geometry, before refinement. The values differ from whole-body source IDs, triangle IDs and current render indices. For unsupported points use `0xffffffff`. Use your own geometry with separate `Float32Array` position and normal attributes, three components each. Attach and skin the panel in the same bind frame as the torso.

```ts
// Call inside an attachment hook after creating and fitting the panel.
// id is the hook's qualified garment property. Save the cleanup function.
function linkPanel(ctx, id, panel, originalTorsoSlots) {
  if (!ctx.garmentMount?.(id) || !ctx.registerGarment) return () => {};
  const skinVertices = Uint32Array.from(originalTorsoSlots, (slot) => slot ?? 0xffffffff);
  return ctx.registerGarment(panel, id, {
    contact: { skinVertices, compliance: 0.74, friction: 0.55 },
  });
}
```

The example uses the default gains. The registration copies and validates the array. Run the returned cleanup before replacing the mesh, editing its topology or disposing it. Rebuild the map for a new cut. Keep rigid pieces and independently simulated `secondary` panels on their existing paths. Registering both movement systems for one panel, or registering the same geometry twice, is rejected. A plugin without a reliable map can omit `contact` and use normal garment manipulation.

The rig restores the local position and normal patch before the next grip, refit, update or release. It recomputes normals only in the affected ring. A contact-free tick skips the panel traversal. Snug built-in panels also sample spring weights near their source skin to prevent a small offset from crossing a joint paint boundary. This is local coupling. It does not provide fabric tension, continuous collision detection or a guarantee against folds in arbitrary layers.

For a runnable registration and release fixture see `apps/web/test/covered-contacts.test.ts`. The [surface audit](STUDIO-SURFACE-AUDIT.md) exercises the complete rig with clothed, synthetic adults.

## 6Z · Matching a bent leg

Shorts and trousers retain their source vertex IDs. Both sides of each cut start from the same fitted weight field. The front waist rotates slightly less than the skin, and the upper thigh receives up to 1.25 mm of extra horizontal ease. These are bind-space fit decisions. They preserve the cut and the four bone slots across repeated ease edits.

When the torso is rebuilt, the lower panels copy only active knee compression targets and corresponding normal deltas. The outside curve travels farther than the lining inside the bend. The outline shares each panel's geometry and follows the same influence. During playback the rig copies scalar weights. The morph budget includes both position and normal textures. Changing the budget releases old textures, refreshes bounds and clears a dropped target from the mesh and outline.

An automatic cloth grip uses the rest positions even if full-range corrective bounds have expanded. User-selected vertices and explicit grip anchors retain priority. The cloth still uses the existing patch and secondary motion systems. This fitted bend correction has finite clearance. A general fabric solver remains future work.

Run `node --import tsx scripts/rig-bend-audit.mjs --cycles --verify` for the clothed sequence, then the normal garment, support and incremental editing tests.

## 6Y.2 · Carrying a flexible band

Keep handling on the normal `createGarmentHandling` clock. A shoulder bag reads the final sleeve-corrected loop in wrist space. The existing 41 four-corner stations are ordered from one buckle to the other. The local width, thickness, length and direction come from those corners. Each frame starts from the authored loop and current sleeve contact, so moving a hand does not accumulate offsets.

The grip uses the fitted finger axes, a smooth load on the bearing palm and a bounded turn of the material. Both ends stay on their fittings. The central channel scales with wrist-to-knuckle distance. A turn along the wrist permits less bending than a turn across the palm. Normals, bounds and the upload range are refreshed on the loop only. External IK or cancellation gives the hand back to the pose controller.

Use the normal handling profile for a custom shoulder bag. Keep the profile and claimed side consistent from start to release. The helper assumes the rectangular loop generated by `bagMesh`. It does not solve arbitrary meshes or track individual threads. Use `node --import tsx scripts/rig-hand-audit.mjs loop return tote messenger --verify` to inspect compact and full-size fixtures. Held contact, self-crossings, passing contact and rail-to-sleeve clearance have separate checks.

## 6Y · Edges, footwear and shoulder contact

The [fitted shell builder](../apps/web/src/lib/rig3d/universal-human-data.ts) takes its support from the welded body before the garment is cut. It includes the shoulder triangles that share the head UV layout. The [support field](../apps/web/src/lib/rig3d/garment-support.ts) smooths the direction of the offset and bridges small creases. At a free edge, one-face corners can reconnect to the interior before the edge rolls. At a panel join, both pieces use the same source vertices. Ease and drape can change without replacing the cut, skin indices or vertex buffers. A change of body shape also reevaluates the offset directions and front bridge.

A shoulder strap can lift over fabric before it leaves the body. The guiding hand follows the displaced bridge and the strap contact is solved again from the nominal bag transform. This prevents accumulating the lift twice. A hand target supplied by the scene retains control.

[Footwear](../apps/web/src/lib/rig3d/fitted-footwear.ts) uses a separate fitted sole, heel, toe and upper. The existing shoe property still selects the pair. The standing contact plane is the fitted sole. The pitched heel and toe drive the shadow during motion. Closed shoes cover the underlying toes. A sandal retains the foot surface and fits its arches to the same sampled rim as the sole. Changing footwear uses normal rebuild and garment handling.

Run `node --import tsx scripts/rig-fit-audit.mjs --verify` at the Base root to check resting shapes, offsets, seam positions and chest coverage. Use `node --import tsx scripts/rig-surface-audit.mjs` to check movement as well. A continuous seam can still compress or roll into the body in a deep bend. These routines do not provide general cloth self-collision or a pressure model for every layer.

Gameplay owns physical copies. Studio handles three other kinds of state. **What the character wears** belongs to the appearance document. **What the character is doing** belongs to a transient action or an authored animation. **How the fabric moves** belongs to the renderer. Keep these lifetimes distinct so replay, undo, save files and headless simulation work even when cloth rendering is disabled.

## 6W · Sustained grips

The [motion adapter](../apps/web/src/lib/rig3d/garment-motion.ts) accepts a registered flexible mesh and a stable property ID. The optional grip point is in mesh coordinates on the right side. Left-hand selection mirrors the point across local X. Direct vertex picks keep their exact anchor. Author centered, symmetric surfaces for this convention. Surfaces without a hand anchor support the same fabric controls without posing an arm.

```ts
const held = garments.hold(propertyId, 'left');
if (held) {
  held.move(0.65, 0.25, -0.5);
  // The host continues its normal rig updates while the user holds.
  // Call held.release() on release or held.cancel() on Escape.
}
```

The first argument is outward travel in 0–1. The others are signed vertical and lateral amounts in −1–1. The adapter rejects nonfinite values, clamps finite inputs and projects the shear onto each rest tangent plane. Zero pull also zeros shear. One spring drives the connected patch. The adapter restores both positions and normals on cancellation. Use `held.owns()` to detect replacement. Stale handles cannot end a newer grab. A hidden or unregistered mesh relinquishes its grip. An occupied hand or a blocked reach can leave the garment under pointer control alone.

This is local deformation with a guided hand target. Full cloth self-collision, asymmetric author-defined paired points, two simultaneous grips and automatic threading through sleeves remain open.

## 6V · Threading the hand through a shoulder strap

The [bag handler](../apps/web/src/lib/rig3d/shoulder-bag.ts) starts rotating the hand during approach and eases out before carry. It turns about the wrist-to-middle-knuckle axis to keep the reach point stable. The forearm takes half the projected twist about its own axis. An inverse local wrist rotation preserves the final palm orientation. Return samples the same motion in reverse.

The [finger fitter](../apps/web/src/lib/rig3d/band-grip.ts) uses more clearance for the thumb than the smaller fingers. This trades some fingertip proximity for fewer vertices inside tight loops. The fit remains approximate. Test both hands, small and large hand scales, placement, interruptions and external hand targets. See the [grip tests](../apps/web/test/studio-band-grip.test.ts). Existing bag profiles opt in automatically through the host. No mod schema changes are needed.

To check playback locally, append `?studioFPS` to the standalone HTML filename. [Studio profiling](STUDIO.md) explains the timing and backing size.

## 6U · Finger and thumb contact

Try the compact example below. Watch the carrying hand turn as the loop leaves the shoulder. Try returning the bag to the shoulder, cancelling mid-lift, setting it down and picking it up again. Only the carrying hand gets the new pose. The existing handling controller gives priority to an occupied hand or an external IK target.

### Integration

- The [bag adapter](../apps/web/src/lib/rig3d/shoulder-bag.ts) supplies the grip envelope, easing out with the support release during table placement. It rotates the wrist about the wrist-to-middle-knuckle axis, preserving the reach point. The carried bag turns across the palm. Placement fades the turn out as the bag folds.
- The [rig](../apps/web/src/lib/rig3d/procedural-anime-rig.ts) starts the carrying fingers relaxed. The pose filter, reach and garment contact passes run before the final finger solve. Recompute from this frame's pose each time. Do not feed solved rotations back into the animation filter.
- [createBandGrip](../apps/web/src/lib/rig3d/band-grip.ts) is an internal renderer helper for the universal two-bone digits. Pass the bound skin, hand, number of sections and the palm fraction. The returned callback accepts the rendered band mesh, starting vertex and closure weight. Each section consists of four consecutive corners around a rectangle, ordered so the first edge spans the width and the next spans the thickness. The adapter supplies the final deformed positions. A missing chain or missing tip weights disables the correction.
- The solver estimates fingertip positions from the most distant tenth of vertices weighted above 0.65 to each terminal bone. It caches curl samples in wrist space for this rig. Each frame it blends nearby sections, computes thumb opposition with a two-link reach, then selects bounded finger rotations. It samples the distal link for clearance and backs off excessive flexion. The pass edits rotations only. It creates no new geometry buffers or save data.
- Register a standard shoulder bag to use this automatically. Adapting another garment family requires its own band geometry and action timing. The helper does not assume that a sleeve, zipper or collar has a shoulder bag’s dimensions.

### Verification and limits

Run `npx vitest run apps/web/test/studio-{band-grip,strap,bags}.test.ts`. The [hand tests](../apps/web/test/studio-band-grip.test.ts) measure actual skinned tip vertices against the final strap triangles on opposite hands and different scales. They also check the free fingers, joint lengths, placement release, external control and cancellation. In the opt-in profiler look for `band grip` while removing a bag.

This is a visual approximation. The two distal phalanges share a rotation and the wrist turn is applied at the hand joint. Clearance probes can miss thin intersections or leave space at the tip. Finger-to-finger contact, palm compression, strap friction and two-way forces remain unsolved. The existing strap solver checks garment contact separately.

## 6T · Grip on short loops

An arm can reach the top of a bag while the palm still misses the strap. The previous action placed the wrist at the reach target. During the lift the bag now follows a point 82% of the way from wrist to middle knuckle. This approximates a grip on the existing skeleton. Finger contact and friction remain approximate.

### Try a compact bag

Build the Base standalone with `npm run build:html`. From the repository root, run the following command and open the new file locally.

```sh
node examples/body-mods/preview.mjs apps/web/dist/lifesim.html compact-demo.html compact
```

Equip a Canvas Tote Bag and open **Room garments**. Select an empty table, choose **Place in 3D**, then try cancelling in mid-lift. Repeat and choose **Put back on**. To move the numbered item onto the table, choose **Set down** and confirm. The [example](../examples/body-mods/compact.js) changes the presentation of the existing item in this demo. It uses a 23 cm case width, 17 cm case height and 22 cm strap rise. The ordinary builds load their usual profiles.

### How the grip works

1. [The adapter](../apps/web/src/lib/rig3d/shoulder-bag.ts) samples the existing lift, outward motion and carry clocks. The arm target can move along the curved shoulder bridge independently of the bag centre.
2. [The reach solver](../apps/web/src/lib/rig3d/bag-reach.ts) measures the upper arm, forearm and palm in rig units. A relatively long upper arm moves the initial target toward the front of the loop. As the bag clears the shoulder the grip slides back to the centre. The elbow can flare only as far as the width and rise permit.
3. After the pose filter, the solver rotates the upper arm, forearm and hand in order. It computes the elbow arc from the projected upper arm length and the reach to the grip. Continuing the tangent near full flexion limits abrupt elbow motion. The wrist triangle allows at most a right angle between the forearm and palm directions at full correction. An unreachable point leaves a gap. No bone translations change.
4. The correction fades during carry. The moving bag follows the palm early in this transition. The existing garment and strap passes fit the posed mesh. The ordinary worn guide, table placement and inventory confirmation remain separate. The profiler's `strap contact` scope measures the strap pass alone.

The [regression cases](../apps/web/test/studio-strap.test.ts) check bone lengths, clearance, return and cancel. For a typical build they check the loop centre. With substantially different upper arm and forearm lengths they measure the nearest point on the strap centreline. A valid profile may still clip an untested pose. A zero gap to a centreline does not establish finger contact or clearance from every surface.

## 6S · Coordinated reach and strap length

The renderer now makes room for a worn shoulder bag before fitting its loop. The same path handles both sides and registered shoulder bag profiles. Use **Room garments → 3D room → Place in 3D** with an equipped bag. Try **Put back on**, or cancel partway through the reach. Try the opposite hand with the [Orchard profile](../examples/body-mods/orchard.js).

### Ownership and order

- [The rig](../apps/web/src/lib/rig3d/procedural-anime-rig.ts) samples animation and resolves hands. It calls the [arm guide](../apps/web/src/lib/rig3d/bag-arm-guide.ts) for a visible worn bag after the pose filter. External hand targets, static poses and the other arm keep their existing behavior. A bag's own grip eases out the correction as the hand takes over. There is no feedback into the pose filter.
- The guide works relative to chest axes and actor scale. The upper arm and forearm rotations each have a 0.58 radian correction limit. It does not translate joints or stretch bones. A lifted elbow reduces guidance.
- [The bag adapter](../apps/web/src/lib/rig3d/shoulder-bag.ts) passes the current lift to the [strap solver](../apps/web/src/lib/rig3d/strap-contact.ts). Lifting widens the envelope sampled above the case. The permitted pivot grows from 0.54 radians while worn to 1.22 radians at full lift. The sleeve determines how much of that range is used. The correction fades out at the held pose.
- The renderer measures the centreline of the authored loop for the current rise and inset. Above 5% extra length it raises the case toward the bridge, up to 19% of the vertical span. If extension still exceeds 8%, it scales the residual displacements together. Each edge length is convex under this interpolation, so the sum stays within the budget. This limits the loop as a whole. Individual sections can still stretch. The folded and held shapes use the original tracks.

No new profile fields, inventory events, pose keys or save changes are needed. The guide and correction are local to one rig. The limit is a visual design choice, independent of the real material properties of a bag.

### Check a profile

Run `npx vitest run apps/web/test/studio-{strap,bags}.test.ts`. The [tests](../apps/web/test/studio-strap.test.ts) include an external hand target, a synthetic high load and dance poses with both shoulder sides. They compare the skinned garment triangles against the visible strap rails, case and buckle bounds. Check the handoff from one pose to the next in both directions. In particular, try the shortest 22 cm loop with a 23 cm wide case. This combination caught the sleeve during lift in 6S and is covered by the 6T regression cases. Avoid assuming a profile clears all poses simply because it validates. This model does not resolve mutual cloth forces, handle friction or arbitrary mesh collisions.

## 6R · Dynamic shoulder contact

Load an equipped tote or messenger bag. Watch the sleeve as the character reaches for the loop. The case can swing clear of the forearm, and the strap bends around the shoulder and elbow. Choose **Put back on** to reverse the movement or cancel the preview. The item stays equipped until a placement is confirmed.

### Renderer sequence

1. The [rig](../apps/web/src/lib/rig3d/procedural-anime-rig.ts) resolves animation, hand targets and fabric motion. The bag adapter retains the authored grip, case pose and unconstrained loop.
2. The [contact pass](../apps/web/src/lib/rig3d/strap-contact.ts) samples the visible top, lining and coverage top on the carrying side. It transforms skinned points to the local coordinates of the bag. A bounded rotation about the bridge lets the rigid case swing away from the sleeve.
3. Each of 41 stations gathers nearby surface samples across the band. A falloff and two slope passes spread support into neighbouring sections. The case follows the buckle displacement so both ends remain attached. The solve starts from the nominal shape each frame. There is no velocity history to clear on a seek.
4. The [bag mesh](../apps/web/src/lib/rig3d/shoulder-bag.ts) updates only the 164 flexible vertices and their normals if they change. The case, trim and buckles keep their original vertices. Worn and moving views share one geometry. The same positions feed the room clearance checks.
5. The correction fades on approach to the palm. Fully held and folded shapes use the grip and support tracks. Removing a profile or disposing the preview drops the per-rig samples. There are no new save fields, engine events, editor properties or profile keys.

### Verification and limits

Run `npx vitest run apps/web/test/studio-{strap,bags}.test.ts`. The [strap tests](../apps/web/test/studio-strap.test.ts) check rail crossings against skinned triangles independently of the contact solver, along with stable hardware anchors, repeat poses, visibility and world transforms. Bag tests cover cancellation, hand conflicts, floor and table support, ownership and replay.

This is a bounded visual fit. It samples the carrying side of supported clothing meshes. It does not simulate tension, friction, arbitrary third-party collision shapes or two-way fabric response. The case clearance uses an approximate depth. Extreme poses, the opposite arm, accessories and motion between frames can still intersect the loop. An absent shell leaves the authored curve intact.

## 6Q · Shoulder bags and one-handed handling

The **Canvas Tote Bag** hangs on the left and the **Waxed Messenger Bag** hangs on the right. At home, select the copy in **Room garments**, choose a free surface or the floor and press **Place in 3D**. Pause in the hand and choose **Put back on** or **Set down**. Escape discards a preview. **Confirm placement** changes the inventory. A placed copy can be collected, worn, passed through a doorway or moved instantly. Give a spare carried copy using the ordinary gift controls.

### Gear and storage

These are real [equipment definitions](../mods/core-life/src/equipment.ts). The [carry rules](../mods/core-life/src/carry.ts) use the preferred owned bag or fall back to the largest available capacity. **Carry** collects a bag and lets the usual priority rule run. **Put on → Confirm wear** explicitly selects that bag and moves its serial to the front of the matching copies. The separate clothing accessory slot remains available. When a placed bag leaves inventory its capacity goes with it. Possessions stay with the actor. Carry allocation and encumbrance update after the move. Bag contents are pooled inventory. A bag is not a nested container.

Style 0.1.4 indexes existing shoulder bags in inventory and storage during load. Only equipment with slot `bag`, a `carry` definition and the `shoulder-bag` tag participates. The [piece index and move reducer](../mods/style/src/garment-pieces.ts) use this content definition independently of the visual provider. An untagged daypack remains ordinary gear. A missing visual provider leaves instant moves available. Placement previews never create items or change carrying capacity. Use the generated action key for the current world when confirming.

### Provider example

Register a shoulder bag using the [existing handling registry](../packages/bundled/src/garment-actions.ts). The [Orchard example](../examples/body-mods/orchard.js) moves the existing tote to the other shoulder and changes its cut. A new item also needs a tagged equipment definition from the content pack. Loading a visual override alone does not grant an item.

```js
const remove = globalThis.__LIFESIM_MOD_API__.studio.registerHandlingProfile({
  version: 1, family: 'shoulder-bag', id: 'example.orchard:market',
  item: 'canvas-tote', hand: 'right', cut: 'flap',
  color: '#9b365c', trim: '#f3bd70', seconds: 2.65,
  width: 0.31, height: 0.225, strap: 0.295
});
```

| Field | Accepted values |
| --- | --- |
| hand | left or right, also the shoulder side |
| cut | tote with outside pocket, or flap with two buckles |
| width | 0.23 to 0.33 metres |
| height | 0.17 to 0.27 metres |
| strap | 0.22 to 0.34 metres from rim to grip |
| seconds | 1.5 to 5 between shoulder and hand |

IDs, ownership of registration, colors and unloading follow the headwear rules below. Built-in items keep their original family. The profile controls all copies of that item in the running host. Use `remove()` to restore the previous default. Build an offline host with `node examples/body-mods/preview.mjs apps/web/dist/lifesim.html orchard-demo.html orchard` after building Base.

### Fit, motion and testing

The [bag adapter](../apps/web/src/lib/rig3d/shoulder-bag.ts) samples the fitted top close to the shoulder at bind time. The strap follows the chest while worn and then lifts and moves outward before lowering. The held loop follows the wrist and middle knuckle. The body stays upright while the loop compresses on release. The clearance sweep includes both wrists and the bag vertices. The room overview uses a simplified shape. This approach has no sliding contact or dynamic strap solver. Near the elbow or during unusual poses the bag can intersect clothing.

The [handling clock](../apps/web/src/lib/rig3d/garment-handling.ts) reserves just the requested hand. A target on the other hand survives. A new target on the carrying hand cancels the preview. Two-handed outerwear and headwear retain their original requirements. Gift staging uses the existing two-person exchange. Playback and appearance exports remain separate from inventory ownership.

Run [the focused suite](../apps/web/test/studio-bags.test.ts) with Vitest and [the keyboard placement case](../e2e/studio-bags.spec.ts) with Playwright. Test with an empty bag slot, two owned bags, an occupied accessory slot and a saved copy in a closet.

## 6P · Detachable headwear

At home, equip a Warm Knit Beanie in the accessory slot. Open **Room garments**, choose an empty spot, select the numbered beanie and choose **Place in 3D**. **Put back on** reverses the lift. **Set down** pauses again before **Confirm placement**. Select that same copy for **Pick up in 3D**. Choose **Put on** and **Confirm wear**, collect it with **Carry**, or choose a destination and walk there. Escape discards an unconfirmed preview. Instant actions remain available. Ordinary equipment changes still use the wardrobe.

### Adding a handling profile

The [Harbour example](../examples/body-mods/harbour.js) decorates an existing item. Use an accessory from your own installed style content to add another cap. Item registration, ownership and the equipment slot remain the content pack's responsibility. The host API is available through the preload callback or after startup.

```js
const studio = globalThis.__LIFESIM_MOD_API__.studio;
const remove = studio.registerHandlingProfile({
  version: 1, family: 'headwear', id: 'example.harbour:watch-cap',
  item: 'knit-beanie', color: '#166478', trim: '#9df3de',
  seconds: 2.85, grip: 1.04, lift: 0.16, crown: 1.12, fold: 0.33
});
const current = studio.handlingProfile('knit-beanie');
// Call remove() on unload.
```

| Field | Version 1 contract |
| --- | --- |
| id | Use the same provider namespace and local key syntax as outerwear. LifeSim reserves its own namespace. |
| item | Existing item identifier, up to 80 lowercase characters including digits and dot, dash or colon, starting with a letter. Only one override per item. |
| color, trim | Six-digit hexadecimal colors with a leading #. |
| seconds | 1.5–5 seconds between worn and held, in either direction. |
| grip | 0.90–1.15 times the fitted side radius. |
| lift | 0.12–0.19 metres above the rim before lowering. |
| crown | 0.95–1.24 times the fitted height. |
| fold | 0.25–0.50 of fitted height at rest. |

The registry validates and freezes a copy. An unknown item produces no controls by itself. An outerwear item or a conflicting provider ID is rejected. Removing an override restores the built-in beanie or returns the item to ordinary actions. A stale disposer returns false. The existing `onOuterwearChange` subscription also invalidates headwear previews. Overrides apply to every copy of an item in that host. Save files keep the serial, inventory and slot independently of the provider.

### Motion and ownership

[Portable sampling](../packages/bundled/src/garment-actions.ts) maps 0 to worn, 1 to held and 1.5 to resting. Reverse changes the phase description. [Shared handling](../apps/web/src/lib/rig3d/garment-handling.ts) owns elapsed time, grip decisions, approach, bend, release, reversal, cancellation and stride. Each family supplies wrist targets and a display surface. [Headwear](../apps/web/src/lib/rig3d/headwear.ts) measures the skull, fits the rim in head space, lifts clear, moves forward and lowers toward the actual wrists. The fitted and moving meshes share one geometry and material. A room uses a small banded proxy for inactive copies. Clearance checks sample the active mesh. The original jacket adapter retains its skinned shell and adjustable sleeves.

Gameplay uses the original move key after confirmation. A blocked wear action still requires the player to free the slot. Neither a preview nor an override writes an appearance keyframe or adds an editor undo entry. The clothed character palette can draw worn headwear, while appearance-only palettes have no inventory. The cap is a procedural fit with a compressed resting shape. Voluminous hair, other attachments and individual fingers have no dedicated collision solver here. Handling profiles currently support the headwear family. Sleeved cuts continue to use `registerOuterwearPath`.

Build the standalone example with `node examples/body-mods/preview.mjs apps/web/dist/lifesim.html harbour-demo.html harbour` after `npm run build:html`. Choose a fresh output path. Run [headwear tests](../apps/web/test/studio-headwear.test.ts) with Vitest and [the browser cycle](../e2e/studio-headwear.spec.ts) with Playwright.

## 6O · Alternate routes and visible room details

Select a destination while holding the garment. The viewer announces the intermediate rooms before the walk. **Alternate route** means the first open chain did not fit. Select an **Unavailable** option to read the reason. Walking stays disabled for that choice. A closed passage or occupied support blocks the instant action too. If only the 3D layout fails, return to **Move without animation**.

### Route API for room packs

- [Room navigation](../mods/core-life/src/rooms.ts) keeps its ordinary shortest path. The additional `floorplanDoorRoutes(layout, from, to, allowed)` generator considers loop-free paths, shortest first, with stable floor plan ordering. A reverse distance map prunes impossible branches. It examines up to 512 edges after computing distances and considers at most four doors beyond the shortest route.
- [Garment permissions](../mods/style/src/garment-pieces.ts) supply the same ownership and door checks to `garmentRooms(game)` and the new `garmentDoorRoutes(game, destination)` generator. A destination can remain reachable by a longer chain after one door closes. Use the action key from the current menu for confirmation. The preview route is never an authorization to move a copy.
- Create `const project = projectHome(game, sourceSpace)` for the current pickup. Call `project.inspect(sourceSurface, roomId, targetSurface)` for a journey or a reason. The original callable `project(...)` still returns a journey or undefined. Use an empty string for the floor. A journey now includes `roomIds` and an `alternative` flag. Keep the projector local to the preview and recreate it after changes to the world.
- The [planner](../apps/web/src/lib/garment-journey.ts) preserves successful projections. On failure it tries up to eleven other open chains, caching the candidates across surfaces. If layouts still overlap it tries aligning the openings further along their original walls. It never narrows the doorway to make a path fit. Reported projection failures describe the first chain. A live clearance failure stops the preview and identifies the hand or garment and the obstacle. Cancel to choose a different destination. There is no automatic replanning mid-step.

### Connected room rendering

[Journey interiors](../apps/web/src/lib/rig3d/garment-interior.ts) share the original stage's unit geometry and material. After a move or resize, the camera tests each part's world bounds with a 1 mm margin. Visible parts occupy a single instance buffer in their original order. The matrix and color buffers are marked for upload only when entries change. Hidden parts still count for planning and collision. The selection overview keeps its original picking IDs. The stage owns all buffers, including the shared geometry and material.

Run `npx vitest run apps/web/test/studio-journey.test.ts apps/web/test/studio-stride.test.ts` for closure rules, longer detours, corner alignment, contact messages and rendering equivalence. The [browser test](../e2e/studio-journey.spec.ts) exercises the unavailable selector, alternate route announcement, keyboard confirmation and selected copy.

## 6N · Carry through a doorway

From **Room garments → 3D room**, select a placed garment, then **Pick up in 3D**. Targets in other rooms include the room name. Choose **Walk there → Set down**. Escape discards the preview, even after release. **Confirm move** takes the player to the destination room and leaves that exact copy there. The selector follows the copy. Use **Move without animation** for an immediate move. The **Carry** button still picks up the garment into inventory.

### Room packs and gameplay

- Give each room a unique, nonempty ID. The [floor plan](../mods/core-life/src/rooms.ts) supplies door connections. The first shortest open chain wins in floor plan order. A room tag of `garment-door-closed` blocks all garment deliveries through that room. Adding `garment-door-closed:bedroom` to an adjacent room blocks only their shared passage in both directions. Preserve other tags such as `bed` or `relax`, which supply default furniture. These tags govern direct garment moves only. Ordinary room navigation and inventory remain available.
- [Garment actions](../mods/style/src/garment-pieces.ts) expose `garmentRooms(game)` for rooms other than the current one in the player's own home. Each entry has an ID, name, ordered doors (undefined if unreachable) and targets. Use `garmentSurfaces(game, roomId)` for occupancy. The floor accepts multiple copies. Surface IDs are local to the room.
- Find a `deliver` choice in `garmentMoves(game)` by serial, destination room ID and optional surface ID. Pass its enabled key to `game.perform`. The engine rebuilds choices and checks ownership, source room, passage and occupancy. Moving furniture invalidates the old key. If a pack removes the source room, use ordinary pickup at home. Duplicate or blank room IDs disable direct transfers between rooms.
- One `style.move-piece` event records the destination and optional entry spot alongside the original location and serial. Its reducer applies the same room and spot update as ordinary entry. Replay needs no geometry, intermediate events, inventory adjustment or wall-clock time. The final room spot is the normal arrival spot. The placement pose stays private to the preview. Existing save rows and older events remain readable. Use updated editions for replaying new deliveries.

### Doorway projection

The [journey planner](../apps/web/src/lib/garment-journey.ts) projects each room along the chain in metres. It fits paired openings on the inferred walls, slides them clear of furniture, then aligns their centers. The character approaches and leaves 61 cm from either side of a 1.38 m opening. A second attempt can expand intermediate rooms along shared walls when compact projections overlap. Pickup and release keep their original geometry. This is a route-specific cutaway. It does not author or store a persistent 3D house.

The map, cutaway walls and clearance tests share the same opening intervals. One actor, canvas and held mesh follow the complete route. See 6O for retries when that chain fails. A blocked approach or overlapping room can disable animation. The instant action still requires an open chain and a valid destination. Reduced motion skips travel and its live sweep. Static furniture and wall bounds do not model crowds or swinging doors.

Run `npx vitest run apps/web/test/studio-journey.test.ts` for route, rig, replay and recovery cases. After a web build run `npx playwright test e2e/studio-journey.spec.ts` for keyboard cancellation, confirmation, focus and return.

## 6M · Foot placement and clearance during a carry

At the pickup hold, choose a **Destination**. The small plan shows the proposed route with a dashed line, a moving dot and a destination ring. The distance is the length of the walk in metres. A **Narrow** marker means the planner had to use the smaller body clearance. **Walk there** starts the preview. If a hand or the held garment cannot pass, cancel and use **Move without animation**. The original copy stays in place until confirmation. The action still requires a valid destination. Reduced motion skips travel.

### Route and motion API

- [Route planning](../apps/web/src/lib/garment-route.ts) resolves the two surface IDs, then calls `planCarryPath(space, start, end, stepLength)`. Each stance is `{ x, z, yaw }` in room metres and radians. This lower-level entry point accepts a doorway approach without registering a clothing surface. The journey planner joins the room-local paths. The result includes `points`, `radius`, `duration` and `sample(seconds)`. Missing or unreachable stances produce no plan.
- [Stride sampling](../apps/web/src/lib/garment-stride.ts) returns phase, progress and foot targets in the actor's local frame. A straight leg adapts the step count to the fitted leg length. A turn steps through the shorter angle. The root accelerates on the first step and slows on the last. Alternating steps have a brief overlap with both feet down. The [rig controller](../apps/web/src/lib/rig3d/body-animation.ts) solves hips, knees, ankles and sole orientation after smoothing. The existing fitted-shoe ground pass remains last. These targets belong to the placement preview only.
- [Clearance](../apps/web/src/lib/rig3d/garment-clearance.ts) uses the same footprints as the plan. The planner prefers a 48 cm radius and can fall back to 41 cm. During the animated transfer the viewer checks the union of the previous and current bounds for each wrist with an 8.5 cm margin and for the actual held cloth with a 5 mm margin. A failed check stops the preview before the next paint and prevents placement. This is conservative between samples. It can reject tight routes and does not test individual fingers, elbows, loose floor piles, decor or every point of a curved sweep. The intentional pickup and release contacts use their existing solver.
- The [placement driver](../apps/web/src/lib/rig3d/garment-placement.ts) retains the actor, room and garment. Only the private preview owns foot targets, route position and contact bounds. There is no new game event, replay format, property or saved state.

Run `npx vitest run apps/web/test/studio-stride.test.ts apps/web/test/studio-transfer.test.ts` for step exchange, turn direction, different body sizes, detours, narrow passages, swept contact and placement. After building, `npx playwright test e2e/studio-transfer.spec.ts` checks the route indicator, cancellation, reduced motion and confirmation.

## 6L · Move a garment across a room

Choose **Room garments** at home. Select a placed copy, then **Pick up in 3D**. While holding it, choose a destination and press **Walk there → Set down → Confirm move**. Escape or Cancel through the final review leaves the original location intact. **Carry** still commits a separate pickup into inventory. **Move without animation** uses the same game action without requiring a 3D provider or WebGL. Reduced motion skips the walking legs and retains the pickup and release.

### Make furniture available

On a placeable, single-instance [furniture definition](../mods/home/src/index.ts), add a finite `garmentHeight` in metres. For example, a desk can include `"garmentHeight": 0.78`. Heights outside 0.70–1.00 are ignored. Use a stable item ID that fits the surface ID syntax after prefixing it with `home:`. Reserve that prefix for furniture. A room spot with the same ID takes priority. The oak desk, standing desk and chest of drawers are working examples. The furniture item provides one top per room address. Keep repeating decor items out of this contract.

[Room assignments](../mods/core-life/src/rooms.ts) resolve saved locations and natural room defaults for both the home UI and garment actions. The existing floor and marked spots stay available. The map uses the furniture strip coordinates. The 3D model represents a top at the specified height, with drawers for the dresser slot. These are simplified shapes. They do not model every piece of purchased decor.

### Gameplay and rendering

The [Style mod](../mods/style/src/garment-pieces.ts) projects `relocate` choices for locally placed copies. Resolve an enabled entry from `garmentMoves(game)` for the serial and destination, then call `game.perform(entry.key)`. An omitted surface means floor. Rebuild choices after a world event. The reducer changes only the surface on the original room record. Inventory, equipment, copy appearance and ownership remain intact. Moving loaded furniture to another room, packing it or replacing it emits `style.detach-surface`. The garment stays on the original floor even if the furniture returns. Missing extensions display an unresolved address as floor. No new save fields are needed. Older builds cannot replay the new actions.

The [route planner](../apps/web/src/lib/garment-route.ts) joins the two interaction stances with the shortest visible path through a graph of obstacle corners. It allows tangent segments and uses 0.72 m/s as a nominal walking speed. See 6M for the current clearance and step timing. A blocked path disables that animated choice. The [viewer](../apps/web/src/lib/rig3d/garment-placement.ts) moves one rig in the original room frame and retargets the held garment to the destination height. After pose smoothing the fitted shoes set the lowest sole on the floor. Bare feet use the existing joint-based grounding. The 6M preview adds planted feet and held-item bounds. Arbitrary collisions with other characters and furniture remain outside its scope. See 6N for travel between rooms.

Run `npx vitest run apps/web/test/studio-transfer.test.ts` for replay, detached surfaces, route planning, shoe height and final cloth coordinates. After building, run `npx playwright test e2e/studio-transfer.spec.ts` to exercise cancellation, reduced motion, canvas reuse, focus and instant moves.

## 6K · Handling garments inside a room

Open **Room garments** at home. **3D room** switches the plan to a cutaway room. Click a piece of furniture, the folded garment or the floor to select that location. Numbered controls and the text list work in either view. Select a particular copy in **Choose a copy**.

Try **Pick up in 3D → Carry**, choose the floor and the same serial, then **Place in 3D → Set down → Confirm placement**. During pickup the character walks to the folded garment before reaching for it. During placement a carried garment moves with the hands. A worn coat stays on until arrival, then comes off. **Put back** reverses pickup and **Put on** offers the usual wear confirmation if the slot is clear. Escape before confirmation cancels only the current preview. Carry commits a pickup, so a subsequent cancelled placement leaves the garment carried. Within the same dialog, an empty destination selects the last retrieved copy automatically. Occupied spots open on a local copy. You can change the selection before acting.

The room dialog uses a local 3D scene in both views. Profile keeps its shorter close-up. The system reduced-motion preference skips the walk. Use the instant buttons for no character animation. If WebGL is unavailable, the plan and instant actions remain usable.

### Coordinates and rendering

The existing 6I room pack contract still applies. The [space resolver](../apps/web/src/lib/garment-space.ts) projects the 6J normalized map positions into a bounded room in metres, with positive X to the right and positive Z down the plan. Room aspect controls the dimensions. The resolver separates coincident locations deterministically, reserves space for each interaction, adds furniture by room kind and tests four straight approaches against the walls, other locations and furnishings. A blocked route can be shortened to a standing start. A room with more than twenty locations including the floor, or without enough standing space, retains the plan and close-up viewer.

The [interior renderer](../apps/web/src/lib/rig3d/garment-interior.ts) batches the props in an instanced mesh. Both views share the same transforms. The overview raycasts an instance to its stable address and redraws on room changes or resize. The handling view aligns the chosen address with the reach depth returned by the placement sampler. The camera follows the approach and the room cuts away near walls. A selected garment uses the fitted shell throughout the interaction. The overview and other copies use simplified folds, with at most five visible per pile. All copies remain in the selector.

The [placement driver](../apps/web/src/lib/rig3d/garment-placement.ts) uses one cycle of the existing walk animation. During approach the fitted pickup mesh cancels the actor's translation so its world position stays fixed without new geometry uploads. The usual dressing action takes over at arrival. The rig, local motion and camera belong to the preview. The only changes to gameplay are the same confirmed style actions as before. There is no change to the player's saved position, simulation clock from preview frames, edition policy or save schema.

This gives room packs an approximate furnished interior. The scene has no continuous navigation, free dragging, full-body collision solver against arbitrary props or simulation of fabric sliding across furniture. Player-purchased decorations are still on the 2D plan. Use marked garment spots for functional surfaces.

Run `npx vitest run apps/web/test/studio-interior.test.ts` for the transforms, reach corridors, ray picking, garment positions and cancellation. Build the web app and run `npx playwright test e2e/studio-interior.spec.ts` for browser coverage.

## 6J · Pick a spot in the room

At home, press **Room garments** above the room tabs when a garment is worn, carried or lying in this room. Choose a numbered point or the matching text button. A jacket marks an occupied spot and a plus marks a free one. When several items share the floor the list shows all serials. Select a specific copy before moving it. For example, pick up a coat, select the console table and choose the same serial in the list to place it there. Escape backs out of the inner preview first. Instant actions commit immediately. Closing the room returns focus to the opener and leaves confirmed moves in place.

[GarmentRoom](../apps/web/src/components/GarmentRoom.svelte) crops the current procedural floor plan and highlights the selected location. It uses a schematic for homes without a floor plan. The [projection](../apps/web/src/lib/garment-room.ts) reads resolved spot positions or the room pack's normalized `rx` and `ry`. Defaults follow the furniture drawn in the map. A pin can shift to stay reachable. The line leads back to the spot and the textual selector includes even spots too crowded for a pin. The icon uses the first copy's saved color or the player's current outfit color.

Room packs use the 6I contract below without new fields. No screen coordinate or map selection enters a save. [Individual garments](../apps/web/src/components/GarmentPieces.svelte) limits the list to this spot plus carried and worn copies, keeps the usual move keys and checks and launches the same 3D viewer. The room plan is a location picker. The viewer stages the selected height in isolation. Moving between supports uses two ordinary moves, pickup and placement.

### Frame pacing

[advanceGarmentFrame](../apps/web/src/lib/rig3d/garment-frame.ts) divides at most 240 ms into up to three equal simulation steps, each at most 80 ms. The first update returning false stops immediately for a decision or completion. The viewer paints the last pose once and sleeps at a decision, except on resize. This bounds catch-up after a stall and preserves motion on slow renderers. It cannot increase the renderer's frame rate. Profile click to first callback, time to hold, rendered intervals, and time to release separately. A rendered frame can now contain multiple rig updates.

Run `npx vitest run apps/web/test/studio-placement.test.ts` for placement, coordinate and timing tests. Run `npx playwright test e2e/studio-placement.spec.ts` after building the web app to cover keyboard and pointer moves, stacked copies and focus restoration.

## 6I · Set down, retrieve and put on

In **Me → Profile → Individual garments**, choose a copy at home. Select the floor or a named surface. **Place in 3D** removes a worn coat or starts a carried copy in the hands. **Set down** plays the reach and release. **Confirm placement** commits it. Press Escape or **Cancel** at any point before confirmation to keep the old state. **Put back on** reverses removal.

Return to the same room. The room shortcut picks up immediately. For the interactive version use **Pick up in 3D** in Individual garments. **Put back** reverses the reach. **Carry** takes the copy without changing equipment. **Put on → Confirm wear** threads the sleeves and equips this copy if its slot is free. Gameplay equipment and the cosmetic appearance in Look Studio remain independent. The viewer shows the selected copy over a neutral lining. Use **Garment looks → Recall look** and save separately for cosmetic changes.

The instant actions work without WebGL, including for items without a fitting profile. A missing saved profile keeps its data and disables the animated route until reinstalled. The 3D version supports registered outerwear only. Requests to move the same item from a new room, an occupied destination or a stale action key are rejected. Changing profiles or hiding the tab closes an active preview.

### Room pack support

The style mod offers a console table in a room tagged `relax`, a kitchen counter for `kitchen`, a dresser for `bed` or a desk for `desk`. An explicit room spot with the tag `garment-surface` overrides these defaults. Multiple marked spots can coexist. Give each a stable ID unique within its room. Each holds one copy. The optional `high` tag raises the target from 0.80 m to 0.94 m. The rest of the room still supports floor placement.

```json
{
  "id": "demo.landing",
  "name": "Hall shelf",
  "posture": "stand",
  "rx": 0.42,
  "ry": 0.32,
  "tags": ["garment-surface", "high"]
}
```

Use this object in a room's `spots` array. The preview uses a standard support at the authored height. It does not load a replica of the room. Width, depth and the two-handed stance are shared. The rig compresses its own shell into folds. Contact is approximate, especially with unusual sleeves, limbs or large proportions. The viewer keeps both feet near the floor and bends the legs and torso before solving hand targets. Loose cloth, garment stacking and arbitrary tabletop coordinates are outside this contract.

### Integrating a move

The bundle exposes `garmentSurfaces(game)`, `garmentPieces(game)` and `garmentMoves(game)`. Use the live action list, including the optional `move.surface` ID for a placement. An absent ID selects the floor. Filter by serial, mode and destination. Show the disabled reason. Pass only the selected current action key to `game.perform` inside the host mutation. One [style event](../mods/style/src/garment-pieces.ts) changes location, count and equipment together. Style 0.1.3 retains the existing room location kind `floor` and adds an optional surface ID. Existing 0.1.2 saves stay on the floor. A missing spot resolves to the floor and remains recoverable. Collection clears the surface ID. Renderer state never enters the save.

[The portable sampler](../packages/bundled/src/garment-actions.ts) takes normalized progress from 0 at the hands to 1 at rest and height in metres (zero or 0.7–1). The same curve runs backwards. [Dressing](../apps/web/src/lib/rig3d/jacket-dressing.ts) drives the reach, fold, release and matching return from the hand pause. The [placement adapter](../apps/web/src/lib/rig3d/garment-placement.ts) shares the [stage](../apps/web/src/lib/rig3d/garment-stage.ts) and [viewer](../apps/web/src/components/GarmentViewer.svelte) with gifts. A completed fold stops updating vertices and normals. A paused scene schedules no frames. Resize repaints the same pose.

Run the [placement tests](../apps/web/test/studio-placement.test.ts) and the [desktop and mobile workflow](../e2e/studio-placement.spec.ts) with the existing Studio suites.

## 6H · Hand a garment to another character

In **Me → Profile → Individual garments**, select a carried, unworn copy and someone present who will accept it. Choose **Review gift**. Use **Confirm gift** for an immediate transfer or **Hand over in 3D** to see the two characters reach for the garment. The animation pauses when they both have hold of it. Choose **Finish gift** to continue. **Keep garment** or Escape cancels until the transfer completes. Completed gifts change gameplay and cannot be undone in Studio.

The [dialog](../apps/web/src/components/GarmentHandoff.svelte) owns a separate [scene](../apps/web/src/lib/rig3d/garment-handoff.ts) with two clothed procedural rigs. The portable `sampleHandoff(seconds)` function describes the offer, shared grip and withdrawal. Time advances by at most 80 ms per frame. The clock waits at 1.35 seconds until confirmed and finishes at 3.1 seconds of motion. Resizing while paused redraws the view. Hiding the tab, closing the view or changing outerwear providers cancels the animation. On context loss or an unreachable grip, return to the review to complete the gift instantly.

The [inventory view](../apps/web/src/components/GarmentPieces.svelte) checks the offer again on completion. Only the existing [style action](../mods/style/src/garment-pieces.ts) can move a copy. Its serial and saved look travel together. No new save fields, events or playback requirements are involved. A folded prop follows the hand sockets using the saved color and cut length where available. It approximates the bundle. Fingers can intersect the folds and extreme proportions may exceed reach. No recipient outfit is auto-equipped.

Use [these tests](../apps/web/test/studio-handoff.test.ts) for the motion clock, reach across different heights, fitted sleeves and history. The [browser test](../e2e/studio-handoff.spec.ts) exercises a live registration and removal between undo and redo.

## 6G · Motion providers and saved garment looks

Try **Character → Clothing → Layers → Try parka** in Animation Lab. Pause playback, clear **Instant** and use **Take off**. This longer zippered cut uses a wider grip, has a flared hem and gathers more fabric in the hands. Use [this preset](../examples/body-mods/parka.studio.json) for a half-open parka with one rolled cuff. The [short open jacket](../examples/body-mods/cropped.js) shows how a provider can reuse the denim inventory item with a different cut and shorter motion.

### Register an outerwear profile

A trusted local extension can call the following after the host API becomes available. For a preload example, see [cropped.js](../examples/body-mods/cropped.js).

```js
const studio = globalThis.__LIFESIM_MOD_API__.studio;
const remove = studio.registerOuterwearPath({
  version: 1,
  style: 'wardrobe.demo:shrug',
  item: 'denim-jacket',
  name: 'shrug',
  closure: 'open',
  cut: 'cropped',
  seconds: 2.1,
  reach: 0.34,
  fold: 0.8,
  sleeve: 0.48,
  gripHeight: -0.2,
  gripDepth: 0.52
});
console.log(studio.outerwearPathsOf());
// On extension shutdown call remove().
```

| Field | Contract |
| --- | --- |
| version | Integer 1. |
| style | Unique lowercase owner and local name separated by a colon. The owner starts with a letter and has 2–48 letters, digits, periods or hyphens. The local name has 1–32 letters, digits or hyphens and starts with a letter. The lifesim namespace is reserved. |
| item | Gameplay catalog ID. Reuse an item for a different visual cut. A missing item permits a visual preview without ownership. |
| name | Plain display text up to 40 characters. The Layers button uses “Try” followed by the name. |
| closure | `open` for a lapel grip or `zip` for a working zipper. Each supports independent cuffs. |
| cut | Optional, defaults to `classic`. The `storm` cut extends the fitted shell and flares the hem. The `cropped` cut raises it over the lining. |
| seconds | 1.5 through 5 seconds to the hold. |
| reach | 0.06 through 0.4 shoulder widths from center for the initial grip. |
| fold | 0.65 through 1.4 times the gathered length. |
| sleeve | Optional fraction of the roll range remaining when the cuff is down, from 0.4 to 1. Default 1. Each cuff can still roll independently to the same upper limit. |
| gripHeight | Optional initial vertical offset in shoulder widths from the chest bone, from −0.32 to 0.2. Default −0.12 for open cuts or 0.08 for zippers. |
| gripDepth | Optional initial forward offset in shoulder widths, from 0.38 to 0.62. Default 0.49. Both offsets blend back into the common hold. |

[Registration](../packages/bundled/src/garment-actions.ts) copies and freezes the profile. Invalid input or a duplicate ID throws before installation. List order starts with built-ins followed by sorted provider IDs. The disposer removes only its own installation. Register before opening an editor when possible. Runtime changes cancel gestures, refresh the registry and rebuild the stage. Compatible edits survive the refresh as described in the [Studio guide](STUDIO.md). Direct tools close. Reopen Clothing to continue. Registration is local to the loaded host. The API runs trusted code and has no sandbox.

The existing top style property carries the style ID into appearances, presets and step-interpolated timeline keys. Install a provider before importing its presets. Saved characters can retain a qualified style ID without the provider. The casual procedural renderer falls back to a shirt. Registered cuts use the existing fitted shell, shirt, skeleton, [handle adapter](../apps/web/src/lib/rig3d/garment-adjustments.ts) and reversible motion. This API targets fitted outerwear with sleeves. Other garment topology, arbitrary meshes, continuous collision, hoods and custom keyframed hand paths need separate support.

To build an offline preview after building Base, choose a new output file.

```sh
node examples/body-mods/preview.mjs apps/web/dist/lifesim.html cropped-demo.html cropped
```

### Remember a look on one copy

1. Carry an outerwear item with a registered profile. In **Me → Edit Body & Outfit**, choose **Garment looks** and select a numbered copy.
2. Pick a cut and color. **Preview only** applies a single undoable edit. Use **Clothing → Adjust** to change cuffs or the opening. Open **Garment looks** again and select **Remember on #…** to stage the current adjustments on this copy.
3. **Save Look** confirms the pending change. **Cancel** discards it. Undo or changing the staged outfit settings withdraws the pending write. The chooser also offers **Discard pending change**. One copy may be written per save. Ownership transfers use a separate confirmation.
4. Choose **Recall look** later to preview the saved fields. **Clear on save** erases the override when confirmed. Missing providers leave the record intact. Reinstall the matching profile for recall.

Remembering or recalling changes the visual outfit. It does not equip an inventory slot. Two copies may have different looks. An equipped, stored, placed or gifted copy keeps its own data. Retrieve an item before editing its look. NPCs keep their own appearance. Saved looks are explicit recall points. Normal changes to the visual look never rewrite them automatically.

Style 0.1.2 adds an optional `look` to each numbered row. Existing 0.1.1 rows keep their serials and have no override. The [Studio adapter](../packages/bundled/src/piece-look.ts) validates the cut, gameplay item, palette color, integer percentages and availability. The [event](../mods/style/src/garment-pieces.ts) copies only topStyle, outfitColor, leftCuffPct, rightCuffPct and jacketOpenPct. Open cuts store zero opening. A null payload clears the look. A plan belongs to the same game and log position. Event replay does not need the installed motion provider. No serial, notes or character identity go into shared appearance exports. See the [unit tests](../apps/web/test/studio-outerwear.test.ts) and [browser test](../e2e/studio-outerwear.spec.ts).

## 6F · Follow one coat through a save

**Try the motion.** In a casual 3D preview choose **Clothing → Layers → Try coat**. Adjust a cuff, turn off **Instant** and choose **Take off**. The character reaches for the open edges, clears the shoulders and holds the coat. **Put back** reverses the pose without committing a change. **Place down** and **Stow coat** commit the layer change once. **Put on** restores the previous cut and sleeve adjustments. A portable [coat preset](../examples/body-mods/coat.studio.json) supplies appearance only.

**Leave a coat at home.** In a game with one matching carried coat, go home and open **Me → Edit Body & Outfit**. Try the same placement, check **Also place on home floor** and choose **Save Look**. The room now offers a pickup button for that copy. Change rooms and return. Download a save file and reload. If the look still matches and there is one matching floor copy in this room, Look Studio can restore its folded preview. Choose **Put on**, check the separate pickup option and save to change both the appearance and ownership state. Unchecked edits affect the look alone. Capture or cancel a gesture before leaving the editor. The save records a room and garment serial, never a hand position or mesh.

**Manage duplicates.** In **Me → Profile → Wardrobe** or the closet, use **Individual garments** to choose a numbered carried or floor piece. Use normal storage to retrieve a closet item first. Pick up a floor item to carry it or pick up and wear it if its slot is free. Floor placement requires the player's own home. Pickup requires the same room. A previous home or removed room falls back to collection at the player's current owned home.

**Give a spare away.** Choose a carried, unworn copy and someone you know in the same room. **Review gift** shows the number and recipient. **Keep garment** cancels. **Confirm gift** transfers this one copy permanently. The recipient keeps their current outfit. Both characters must know each other's names. A busy person, negative affection or trust, or tension of 30 or above blocks the offer. These are current gameplay choices. Transfers cost zero game minutes like moving items in storage. Standard equip actions retain their usual cost. Gameplay transfers stay outside Studio undo.

### Integration contract

- The [portable sampler](../packages/bundled/src/garment-actions.ts) resolves a visual style with `outerwearPath(style)`. Pass the returned profile to `sampleOuterwear(profile, progress, reverse)`. The built-in jacket uses a zip and 2.55 seconds. The open coat uses a lapel reach and 2.25 seconds. Both share a shirt, cuff controls, the existing grip targets and the same surface adapter. The coat is a stylized hip-length variant. Custom mesh paths, full cloth contact and fully simulated hands remain open work.
- The [style mod](../mods/style/src/garment-pieces.ts) supplies `garmentPieces(game)` and `garmentMoves(game)` via the bundle. Match by serial. Use the returned enabled option's key with `game.perform` after explicit confirmation. Refresh options after every mutation. Action keys include the event sequence. The action rechecks availability, emits a movement event and updates encumbrance. Rendering and presets have no authority to change stock.
- For combined Look Studio saves use `planStudioGarment(game, item, wear, floor)` and revalidate with `applyStudioGarment` as described below. Pass true for floor placement. Pickup is offered for a single placed copy without carried candidates. Use the individual controls for ambiguous copies. A gameplay change in Wardrobe leaves any custom visual look intact.
- Register a garment with a matching item and slot in the existing gameplay registries to participate in stock tracking. A visual layer alone is insufficient. The two built-in motion profiles link `jacket` to `denim-jacket` and `blazer` to `wool-coat`. See 6G above to add external profiles at runtime. Third-party garments can use ownership independently of animated removal.
- Style 0.1.1 indexes existing counts during migration. Inventory and container counts remain authoritative there. The `style.garments` world flag stores the next serial and rows with item, serial, kind and location. Floor rows also retain owner and optional interior ID. The first carried copy of a worn item holds its equipped identity. Storage moves spares first unless a wardrobe action specifies the worn copy. Old saves cannot reconstruct prior duplicate identities. Counts beyond 1,000 per location and item stay outside individual tracking. Missing definitions are hidden. Saved outfits skip missing items and can retrieve available closet stock.
- Normal stock events produce recorded `style.index-stock` updates. Movement records `style.move-piece`. Replay runs reducers without issuing hooks again. Do not edit the index directly. Use matching versions for both editions. See [headless cases](../apps/web/test/studio-pieces.test.ts) and [browser checks](../e2e/studio-pieces.spec.ts).

## 6E · Reversible jacket dressing

Open the casual procedural 3D preview in Character Wizard, Look Studio or Animation Lab. Under **Clothing**, select the top layer. Choose **Wear jacket** if another top is selected. Try a partial sleeve roll first. Leave **Instant** unchecked, then choose **Take off**. The character reaches for the closure, slips the shoulders out and gathers the sleeves into their hands. The fitted shirt stays on.

| While holding | Result |
| --- | --- |
| Stow jacket | Remove the outer layer in the appearance document. |
| Place down | Let the jacket settle beside the character. Click the folded jacket or use **Put on** to retrieve it. |
| Put back | Reverse the motion without an edit. |
| Stop or Escape | Immediately restore the starting layer and adjustments. |

All choices work with Tab and Enter. **Instant** skips the hold and is the default with reduced motion. Scene hand targets and blocked grips interrupt dressing. Changes to the document, rig replacement or window blur also cancel an unfinished gesture. Playback can stay paused. Use **Full** framing to see the floor.

### Three separate lifetimes

1. The [portable sampler](../packages/bundled/src/garment-actions.ts) takes absolute progress and a reverse flag. Progress runs from 0 (worn) to 1 (held) in 2.55 seconds of animation time. Placement continues to 1.5. Frame advances cap at 100 ms so slow machines can take longer. The reverse flag changes the phase text. Sampling at the same progress gives the same weights.
2. The [rig adapter](../apps/web/src/lib/rig3d/jacket-dressing.ts) temporarily opens the existing fitted seam and sends two targets to the pose controller. After posing, it reads skinned vertices and elbow and wrist positions. One lazy surface borrows the jacket material. Its geometry is released with the rig. A stationary hold skips surface writes. The folded pose belongs to the current Studio stage. Redo restores the layer state alone. Floor position, hand targets and motion progress stay out of saves, timelines and presets.
3. The [shared controls](../apps/web/src/components/StudioClothing.svelte) request the existing wardrobe plan and commit the layer patch once after completion. The stored style, opening and cuffs survive. The stage reuses the fitted jacket, shirt, skin and skeleton when the layer changes alone. It falls back to a rebuild for changed dependencies and installed rig hooks. Hidden garments cannot be pulled. A 22 CSS pixel picking radius fills gaps in the folded jacket when the pointer misses visible surfaces. Use the existing **Layers** review for dependent pieces.

### Optional ownership in Look Studio

An outfit remains freely editable without owning any item. In **Me → Edit Body & Outfit**, an eligible player can explicitly match the visual jacket to a single owned Vintage Denim Jacket. Check the separate inventory control and choose **Save Look**. The normal two-minute wardrobe action equips from the player or home closet. Removal returns it to the home closet at home or keeps it carried in an eligible changing room. Cancel leaves gameplay untouched. A checked proposal is scoped to the current preview and must be selected again after changing the look.

The [style mod](../mods/style/src/index.ts) exposes `planStudioGarment(game, itemId, wear)` through the bundle for other registered garments. An absent proposal means no relevant action. Display any `reason` and disable the option. Only after player confirmation call `applyStudioGarment(game, proposal)` within the host mutation. It returns an error string on refusal. Keep the proposal in memory only. The host rechecks the actor, location, event log position, slot, accessible stock, closet capacity and action availability before using `game.perform`. No garment is granted by a preset. A provider must supply an existing catalog entry and gameplay action. The original 6E flow used only the existing stock counts.

### Scope and verification

This path is authored for the casual procedural jacket. Other pieces keep their existing interactions. The sleeve slide and folds are approximations. Wrists can miss the fabric or clip in extreme poses. Clearance checks apply to hand targets, without continuous cloth collision. A staged jacket moves with the preview root. See 6F above for room placement, serials, gifts and the second path.

Run `node_modules/.bin/vitest run apps/web/test/studio-dressing.test.ts` and, after building, `node_modules/.bin/playwright test e2e/studio-dressing.spec.ts`. With High detail and `?studioProfile#animation-lab`, pause, fit the jacket, reset `window.__studioProfile` and inspect its report at the hold. Look for `jacket opening`, `jacket surface` and the absence of build counters. After **Place down**, expect one `jacket layer` update on an unmodified Base rig. The counters record CPU work. They exclude asynchronous GPU completion.

## 6D · Secondary motion and collision

Choose **Character → Clothing → Fabric** in Animation Lab. The same strip is available in the Wizard and Look Studio on the procedural 3D preview. Choose **Wear skirt** or wear a dress. **Breeze** and **Reverse breeze** send short opposing pulses. Use **Settle** to clear momentum and return to the underlying fit. A moving actor can set the cloth moving again. Uncheck **Fabric motion** to keep the fitted surface. A paused pose holds the last frame. Resume motion to use either breeze.

Build the [travel cape](../examples/body-mods/cape.js) with the existing preview tool and load [the jacket, skirt and cape preset](../examples/body-mods/breeze.studio.json) from Character → Presets.

```sh
node examples/body-mods/preview.mjs apps/web/dist/lifesim.html /tmp/cape-demo.html cape
```

Choose **Back** under the viewport. Pull the cape directly, let go and try a breeze. Try the same actions from the front on the skirt. The solver temporarily yields the picked surface to the drag. The original tug and release system remains the sole writer until the pull ends. The other panels can keep moving. A dress still owns both of its garment meshes.

### Provider contract

A trusted wearable provider can opt a fitted surface into secondary motion when registering it. Keep the existing registration checks and dispose the returned binding before releasing the mesh.

```ts
const detach = ctx.registerGarment?.(mesh, 'example.cape:mantle', {
  secondary: 'back',
  radius: 0.15,
  travel: 0.075,
});
// On unmount
detach?.();
```

- Use `back` for a rear hanging sheet and `tube` for a closed skirt. Local Y runs from hem to upper seam. X spans a sheet. A tube wraps around Y, with positive Z facing forward. Use a single continuous panel and private indexed geometry with writable Float32 position and normal triples. The included cape uses 21 by 25 vertices. Supply enough samples for every grid cell. Unsupported sparse panels retain their fitted representation. Rigid pieces never enroll.
- Keep any attachment-level motion independent of the panel buffer. The cape preserves the shoulder rotation spring for compatibility and consults `ctx.fabricMotionEnabled?.()` to honor local motion settings. Hosts that lack secondary motion can continue using the original gesture API.
- The [Three.js adapter](../apps/web/src/lib/rig3d/fabric-motion.ts) owns per-rig buffers. A tube uses 16 × 8 particles and a sheet 11 × 8. Guides follow the current animated shape. Fixed 1/120 second steps apply inertia, gravity, damping, near and two-hop links, bounded movement and contact projection. Interpolated displacements are transformed back into the original geometry, including inverse blended skin transforms. This retains the cut, UVs, topology and gesture indices.
- Thigh proxies use cross sections of the fitted skin. The rig also supplies shin and torso capsules. A cape can slide over sampled rear points from a skirt. Contact damps sliding. This is one-way, short-range separation. It does not cover self-contact, arbitrary layer pairs, full scenes, hands gripping moving folds or a swept collision path. Deep bends, close seams, extreme cuts and vigorous movements can still clip.
- The local switch starts off with reduced motion. A lower-cost fallback is available by turning motion off. Appearance scrubs and paused timeline previews suppress simulation. Refits, rig swaps, backwards time and long frame gaps clear motion. Large guide jumps reinitialize particles. Wear choices remain ordinary document edits. No wind, solver buffers, motion preference, scene action or contact state enters undo, save data, exported presets or replay.

### Instrumentation and verification

Use `?studioProfile#animation-lab` and inspect `window.__studioProfile.report()`. The **fabric frame** timer includes **fabric guides**, **fabric solve**, **fabric surface** and **fabric normals**. The inner timers count panels. Frame counts span all active panels. Normal timing includes bounds. Frame timings exclude rendering and GPU completion. The rig's `fabric.stats` reports particle counts, contact corrections, maximum guide offset in metres, layer samples, layer corrections, steps and resets. Corrections can repeat for the same point during a step.

```sh
node_modules/.bin/vitest run apps/web/test/studio-fabric.test.ts
node_modules/.bin/playwright test e2e/studio-fabric.spec.ts
node --expose-gc --import tsx scripts/studio-fabric-bench.mjs
```

The [benchmark](../scripts/studio-fabric-bench.mjs) compares complete headless rig updates at 30 and 60 Hz, including the fitted fallback, then repeatedly creates and retires paired garments. Use an otherwise idle machine for comparisons. These rates are input schedules. Browser display performance must be measured separately.

## 6C · Jacket opening and sleeve rolls

In the procedural 3D preview choose **Clothing → Top layer**. Put the top back on if it is off. Choose **Wear jacket** to replace a short-sleeved cut, or **Adjust** on a jacket, hoodie or sweater. For a known starting outfit use [this jacket preset](../examples/body-mods/jacket.studio.json).

- Face the character and zoom to the upper body. Drag down along the front of the jacket to open it, or up to close. Drag either forearm up to roll the sleeve, down to unroll. Left and right are the character's own sides. Hold Shift to orbit with a mouse.
- Alternatively select a handle and use its range with the arrow keys. Enter on **Unzip**, **Zip up**, **Roll up** or **Roll down** starts a hand action. The suggested endpoint depends on which half of the range you are in. Use **Stop** or Escape during motion. **Instant** skips the hand action and defaults on with reduced motion.
- Turn **Adjust** off to resume free pulling. Taking off a layer still uses the existing outer-layer command. The adjustment values stay with the look when the top is off or incompatible. A new compatible top reuses those values.
- Search Outfit in Advanced mode for numeric entry or reset. Import the [four-key example](../examples/body-mods/jacket.timeline.json) in Timeline, then scrub backwards. The keys restore garment positions at arbitrary times. A separate finger or hand performance is not recorded.

### Adapting the motion

The portable [action planner](../packages/bundled/src/garment-actions.ts) is exported from `@lifesim/bundled`. A host supplies a handle, two absolute percentages and the hands it has already reserved. The zipper can switch hands. A sleeve requires both hands. Hosts may supply their own descriptor to the planner. The three interactive mesh bindings presently ship with the procedural rig.

```ts
import { garmentHandles, planGarmentAction } from '@lifesim/bundled';

const zipper = garmentHandles[0];
const motion = planGarmentAction(zipper, 10, 80, ['right']);
const frame = motion.sample(0.9);
// motion.hand is "left". frame includes phase, value, weight, supportWeight and done.
```

The planner rejects nonfinite times and endpoints outside 0–100. The 1.65 second path has reach, grasp, move and release phases. Sample in seconds from the start. Repeated samples have no side effects. Hosts can use the fifth argument for immediate completion. On the fitted rig, call `rig.beginGarmentAction?.(key, to, finish)` once and drive the existing update loop. Catch rejected starts. The completion callback receives success and a message. Only commit on success while the same actor and document are active. `rig.adjustments?.cancel()` restores the starting fit. Studio also cancels on competing edits and rig retirement. The gesture clock runs on real frame time during a paused pose and caps each step at 100 ms.

### Data and rendering

| Public property | Available on | Increasing value |
| --- | --- | --- |
| `lifesim.look.jacketOpenPct` | Jacket | Lower the zipper |
| `lifesim.look.leftCuffPct` | Jacket, hoodie, sweater | Shorten the left sleeve |
| `lifesim.look.rightCuffPct` | Jacket, hoodie, sweater | Shorten the right sleeve |

Each registry value is a number from 0 through 100. Missing values resolve to zero. The existing visual look stores decimal strings. Presets and version 3 tracks use numbers. No new body dimensions or save version are required. Legacy timelines still use their original domains.

The [rig adapter](../apps/web/src/lib/rig3d/garment-adjustments.ts) starts each deformation from the last fitted, unadjusted buffer. Paired front vertices form the two zipper edges over a fitted inner layer. Separate forearm projections gather each sleeve. Changing only these fields updates positions, color, normals and bounds in place. Changing the underlying cut can rebuild the rig. In a profiling build or with `?studioProfile#animation-lab`, reset `window.__studioProfile` after the jacket appears and inspect its `report()` after a drag. The garment adjustment timer measures document-driven mesh updates. Local hand motion also runs in the animation loop.

Scene hand targets take priority. Checks cover reach, hand occupancy and a 22 mm clearance around proposed targets against active scene colliders. They do not sweep the entire arm or simulate contact between fabric layers. The hand pose approximates a grip and can clip in unusual poses. The liner stays on. Arbitrary mod mesh handles, automatic NPC decisions, a timed hand-action track and continuous removal to inventory are still open. The gesture applies to casual procedural 3D clothing. Portraits, imported avatars and special scene overrides retain their existing rendering rules.

## 6B · Clothing layers and compatible pieces

Open **Clothing → Layers** in any shared procedural Studio preview. Pieces appear from outermost to innermost. Select one to see its coverage, material, side, cut, sockets and requirements. Tab to the action and press Enter. Escape dismisses the panel. For a change involving several pieces, **Keep outfit** cancels everything and **Apply changes** records one undo step.

### Two independent providers

Build the [cape](../examples/body-mods/cape.js) and [trail gear](../examples/body-mods/trail-pack.js) together in a separate local demo.

```sh
node examples/body-mods/preview.mjs apps/web/dist/lifesim.html /tmp/layers-demo.html layers
```

1. Open the demo at the Animation Lab route. Choose Character → Clothing, then the Back orbit button under the viewport.
2. Open Layers. Select Bedroll and choose Put on Bedroll. The bedroll needs a pack. The pack occupies the same back slot and depth as the cape. Review all three changes, try Keep outfit, then repeat and apply. One undo restores the cape. If the shirt was off, putting it on is a fourth change.
3. Take off the top with the pack and roll on. The two dependent pieces come off with it. Shoes stay as they were. The pack and roll are rigid. The cape retains its original fabric controls.
4. Under Presets open the [trail outfit](../examples/body-mods/trail.studio.json). On a character wearing the cape, uncheck the cape row. Studio explains the conflict and disables Apply selected. Restore the row to apply the outfit. Use the [three-key trail timeline](../examples/body-mods/trail.timeline.json) to try the same pieces over time.
5. In ordinary Base, open the [dress preset](../examples/body-mods/dress.studio.json). The top and skirt now share one property and color. The prior bottom cut and wear choice remain stored. Taking off the dress reveals the saved choice, including its coverage layer if removed. Selecting the dress is independent of identity.

### Provider contract

The stable, qualified property ID remains the garment ID. Keep the original two-state field, declare public sharing only when appropriate and add a versioned descriptor under `studio.wearable`. This example uses the pack declaration.

```js
{
  version: 1,
  layer: 30,
  slots: ['back', 'shoulders'],
  covers: ['back'],
  symmetry: 'center',
  requires: ['lifesim.look.topLayer'],
  mounts: [
    { cut: 'high', sockets: ['packAnchor'] },
    { cut: 'standard', sockets: ['chest', 'lUpperArm', 'rUpperArm', 'hips'] }
  ]
}
```

- The host reserves depths through 10. Providers use integers from 11 through 100. A shared slot at the same depth is exclusive. Different depths can overlap. The ordered list of coverage regions is descriptive. It grants no authority to hide skin, replace base layers or change an edition gate.
- Requirements refer to other qualified garment IDs on strictly lower layers. A missing, circular or inverted requirement cannot equip. A missing socket selects the next complete cut. If none fits, Studio names the unavailable sockets. Symmetry describes a center, paired, left or right piece. Pair geometry remains provider-owned. The material determines permitted manipulation. Rigid items can be selected, equipped and removed. Fabric also permits a pull.
- In a matching rig attachment hook, call `const mount = ctx.garmentMount?.(property)`. Return early if absent. Otherwise attach to the chosen sockets from `ctx.bonesByName`, using `mount.cut` to choose the shape. Register every pickable mesh and release it before disposal. The hook cannot register another owner's property. Registration alone cannot hide arbitrary geometry created by a provider. Respect the mount result before building any part.
- The public two-state fields from 6A work without a descriptor. They receive an isolated slot with their qualified ID and a standard hips mount. Private, adult-only and developer-only fields do not enter this catalog. A missing provider leaves existing custom data in its owning record. Unavailable fields in an imported preset are skipped. Reinstalling the original provider makes its stored values eligible again.
- The bundled procedural rig supplies actual bone names. For another skeleton, pass the available socket names to the portable resolver. The extra-limb and tail examples are headless capability tests. This phase adds no new species mesh or automatic rig retargeting.

### Resolution and integration

`createWardrobe(pieces, sockets)` in core-life is exported through the bundled package. It depends only on scalar property reads and socket names. A piece combines the descriptor with id, label, material and initial state. Its provider is the ID namespace. `resolve(read)` evaluates inner to outer with stable ID tie-breaking. It reports wear intent, resolved mount, stored state and conflicts. In an incompatible existing load, the first compatible piece occupies its slot and later conflicts remain dormant. No load-time rewrite occurs.

`plan(read, id)` computes the complete wearable change. It recursively satisfies dependencies, clears conflicting pieces and removes their dependents. `check(before, after, ids)` evaluates the final candidate. A new conflict rejects the entire edit. The shared document invokes this check after scalar validation and before publishing a patch, including presets and animation previews. Imported selections are checked separately from the rest of the file. Undo and redo restore the original sparse values. Changes outside clothing can still edit an old save with unavailable gear.

The resolver is deterministic and headless. The 3D adapter owns meshes and skin visibility. An outfit swap can require a structural build. Layer ordering does not solve physical collisions. Straps can clip during extreme poses. Existing scene uniforms, lower coverage and access gates keep their original authority. Use the [Studio guide](STUDIO.md) for history and timeline behavior.

Run `node_modules/.bin/vitest run apps/web/test/studio-layers.test.ts apps/web/test/studio-wardrobe.test.ts` and the Playwright specs for studio-layers and studio-wardrobe. The paired standalone edition test checks that removing shoes survives export and a cross-edition import into Look Studio.

## 6A · Try the working slice

Open Animation Lab → Character, or the expanded procedural 3D preview in the Wizard or Look Studio. Choose **Clothing** in normal clothing mode. To return to Sculpt, turn Clothing off.

- Drag a visible top or leg panel. Pull distance controls tension and the vertical direction adds lift. Release it to spring back. Escape cancels immediately. Hold Shift to orbit without picking. Use the piece list for small, hidden or hard-to-reach pieces.
- With **Top layer** selected, activate **Tug**. A free right hand reaches toward a point on the fitted top, the material moves and the grip releases. Existing scene hand targets take precedence. Other fabric without a reach anchor can still move. Shoes are rigid.
- Drop onto **Take off** or activate the button. The appearance changes once. **Put on** restores the chosen cut and colors. A lower layer maintains coverage. Use undo, redo, a property reset or Restore original. Cancel in Look Studio discards the draft. Save Look uses the ordinary engine path.
- Open [the wardrobe timeline](../examples/body-mods/wardrobe.timeline.json) in Timeline. Step through Dressed, Shoes off, Base layers and Ready. A version 3 choice switches discretely. Temporary pulls and simulated motion do not enter the file. Keep or revert a playback preview before changing layers.
- Try the [travel cape](../examples/body-mods/cape.js) with **Full** and **Back** selected. Rear crops to a lower region. Select Travel cape or pull the amber panel directly. Walk and turn to see the attached panel follow the spine. Its additional swing responds to changes in hips velocity.

## 6A · Contract and ownership

The IDs are `lifesim.look.topLayer`, `lifesim.look.bottomLayer` and `lifesim.look.shoeLayer`. Values are `worn` and `removed`. Missing values inherit worn. The selected style and color remain in the original record. A palette adapter supplies effective styles to secondary views and the procedural renderer builds matching coverage and updates hidden skin triangles. The existing basewear, scene outfit and edition rules still determine which view can appear. Layers are independent of gender, pronouns, body shape and identity.

StudioClothing reads eligible public definitions from the same registry as the inspector. A private or developer control does not become a direct manipulation tool. Session validation, presets, resets, history, appearance keys and existing save events provide the persistent path. The 3D stage supplies the first visible surface hit. Only explicitly registered objects can be manipulated. Skin, outlines and inner coverage pieces have no wear operation.

During a pull the rig updates one indexed surface. Starting from the picked vertex it follows connected neighbors within the response radius. It pins boundary vertices, attenuates their neighbors and applies a bounded, damped outward displacement in rest space before skinning. A scripted grip samples a skinned vertex in world space for the existing IK controller. Cancellation, disposal and refits restore the original position and normal arrays. The spring uses bounded steps. Runtime mesh buffers never enter history. Changing visibility is structural because it also changes which body triangles are drawn. Fit sliders retain the existing refit path.

### Adding a piece

Use one public, qualified select field in an existing extension. A short example for an extension named `example.cape` follows.

```js
{
  key: 'mantle', kind: 'select', label: 'Travel cape',
  defaultValue: 'worn', progression: true,
  options: [{id: 'worn', label: 'Worn'}, {id: 'removed', label: 'Removed'}],
  studio: {garment: 'fabric', region: 'Outfit', share: true, affects: ['attachment']}
}
```

Mount only for a compatible outfit, provider, skeleton and worn state. Use a rig attachment hook with the same owner ID. Register each independently selectable outer mesh under the same qualified property. The hook must own its meshes and release them when disposed.

```js
const unregister = ctx.registerGarment?.(mesh, 'example.cape:mantle', {
  radius: 0.15, travel: 0.075
});
// In the hook's dispose method, before freeing the mesh
unregister?.();
```

- Flexible surfaces need their own indexed triangle geometry and separate three-component Float32 position and normal attributes. Use rig units, with a radius of 0.025–0.30 and positive travel up to 0.09. Defaults are 0.14 and 0.055. A local THREE.Vector3 grip enables the reach. Omit it for pieces beyond the free hand's reach. Use `garment: 'rigid'` with `rigid: true` for hard pieces.
- Mark `garmentFitIndependent` only if the piece can remain in place through ease and drape changes. Rebuild or cancel an active pull before changing the mesh's rest buffers. Avoid sharing writable attributes with other characters. Feature-detect the hook on older hosts. Only opt in to sharing and progression for public, portable data.
- The complete example uses the existing mod API. Run `node examples/body-mods/preview.mjs apps/web/dist/lifesim.html /tmp/cape-demo.html cape` after building Base. This creates a separate offline demo. JavaScript extensions run as trusted local code.

### Scope and known limits

This slice gives the player a real local pull, a short character tug and a reversible outfit switch. The hand target is approximate. It can miss on extreme proportions or intersect the cloth. In the original 6A implementation removal switches meshes immediately. See 6E above for the reversible jacket and optional owned-item action. Cut boundaries stay pinned and rigid footwear moves only with the foot. Clothing with a large range of motion, especially the example cape, can clip through the body. Only the procedural 3D Studio rig supports the direct gestures. A portrait uses an approximate fallback. Special scene outfits can override the casual outfit.

## Verification

Run `node_modules/.bin/vitest run apps/web/test/studio-actions.test.ts` for motion planning, obstructed hands, mesh restoration and serialization. After building, run `node_modules/.bin/playwright test e2e/studio-actions.spec.ts` to cover the shared controls, cancellation, keyboard and timeline.

Run `node_modules/.bin/vitest run apps/web/test/studio-wardrobe.test.ts` and the existing incremental and timeline suites. Run `e2e/studio-wardrobe.spec.ts` against a built app using the repository's Playwright setup. In a profiling build opened with `?studioProfile#animation-lab`, hold detail constant, let the initial frame settle, reset `window.__studioProfile` and compare its report after a pull with the report after taking a piece off. A pull must leave history and build counters unchanged. Repeat with the cape installed and without it.
