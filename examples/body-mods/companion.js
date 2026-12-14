// MIT. A standalone MOD_API_VERSION 1 example, loaded before the game module.
(function () {
  const id = 'example.companion';
  const key = (name) => id + ':' + name;
  function install(api) {
    if (!api.isModApiCompatible(1)) return;
    api.registerAnatomyExtension({
      id,
      label: 'Companion forms',
      description: 'The frame slider takes over the base shape on first edit. Ears follow the head in every pose.',
      studioPresets: [
        {
          label: 'Copper fox',
          values: { ears: 'cat', size: 118, tilt: 18, tail: 'brush', tint: 'copper', length: 114, curl: 40, sway: 75, stiffness: 12 },
        },
        { label: 'Remove companion attachments', values: { ears: 'none', tail: 'none' } },
      ],
      fields: [
        { key: 'frame', kind: 'slider', label: 'Frame blend', min: -100, max: 100, step: 5, defaultValue: 0, bodyMorph: 'frame' },
        {
          key: 'ears',
          progression: true,
          kind: 'chips',
          label: 'Ear shape',
          defaultValue: 'none',
          options: [
            { id: 'none', label: 'Original' },
            { id: 'cat', label: 'Pointed' },
            { id: 'dog', label: 'Folded' },
          ],
        },
        {
          key: 'tail',
          progression: true,
          kind: 'chips',
          label: 'Tail',
          defaultValue: 'none',
          options: [
            { id: 'none', label: 'None' },
            { id: 'long', label: 'Long tail' },
            { id: 'brush', label: 'Brush tail' },
          ],
        },
        { key: 'curl', progression: true, kind: 'slider', label: 'Tail curl', min: -60, max: 100, defaultValue: 30 },
        { key: 'size', progression: true, kind: 'slider', label: 'Ear size', min: 60, max: 150, unit: 'pct', defaultValue: 100 },
        { key: 'tilt', progression: true, kind: 'slider', label: 'Outward tilt', unit: 'deg', min: 0, max: 50, step: 1, defaultValue: 12 },
        { key: 'length', kind: 'slider', label: 'Tail length', min: 55, max: 155, step: 1, unit: 'pct', defaultValue: 100, progression: true },
        { key: 'sway', kind: 'slider', label: 'Tail movement', min: 0, max: 150, step: 1, unit: 'pct', defaultValue: 100, progression: true },
        { key: 'stiffness', kind: 'slider', label: 'Tail stiffness', min: 0, max: 100, step: 1, unit: 'pct', defaultValue: 0, progression: true },
        {
          key: 'tint',
          kind: 'select',
          label: 'Attachment color',
          defaultValue: 'hair',
          options: [
            { id: 'hair', label: 'Match hair' },
            { id: 'copper', label: 'Copper' },
            { id: 'snow', label: 'Snow' },
          ],
          progression: true,
        },
      ].map((f) => ({
        ...f,
        studio: {
          share: true,
          region: ['size', 'tilt', 'ears'].includes(f.key) ? 'Ears' : f.key === 'frame' ? 'Body' : 'Tail',
          keywords: f.key === 'curl' ? ['curvature'] : [],
          affects: [f.key === 'tint' ? 'material' : f.key === 'frame' ? 'morph' : 'attachment'],
        },
      })),
    });
    api.registerRig3DAttachmentHook({
      id,
      label: 'Companion ears',
      garmentFitIndependent: true,
      liveCustomAnatomyKeys: [key('size'), key('tilt'), key('curl'), key('length'), key('stiffness'), key('sway'), key('tint')],
      mount(ctx) {
        const T = ctx.THREE;
        const head = ctx.bonesByName.head;
        const kind = ctx.customAnatomy?.[key('ears')];
        const tail = ctx.customAnatomy?.[key('tail')];
        const hasTail = ctx.bonesByName.hips && ['long', 'brush'].includes(tail);
        const hasEars = ['cat', 'dog'].includes(kind);
        if (!head || (!hasEars && !hasTail)) return;
        const folded = kind === 'dog';
        const skull = ctx.root.getObjectByName('head_skin')?.geometry;
        if (!skull) return;
        skull.computeBoundingBox();
        const box = skull.boundingBox;
        const width = box.max.x - box.min.x;
        const center = box.getCenter(new T.Vector3());
        const group = new T.Group();
        group.name = id;
        group.userData.studioPick = { owner: id, region: 'Ears', property: key('size') };
        head.add(group);
        const outer = new T.MeshStandardMaterial({ color: ctx.palette.hair, roughness: 0.84 });
        const inner = new T.MeshStandardMaterial({ color: new T.Color(ctx.skinHex).lerp(outer.color, 0.28), roughness: 0.9 });
        const geo = folded ? new T.SphereGeometry(1, 20, 14) : new T.ConeGeometry(1, 2, 24);
        const chain = [];
        const tailGeo = hasTail ? new T.SphereGeometry(1, 12, 10) : null;
        if (hasTail) {
          const socket = ctx.anchors.pelvisPosterior.clone();
          const hips = ctx.bonesByName.hips;
          const length = width * (tail === 'brush' ? 0.31 : 0.4);
          let parent = hips;
          for (let i = 0; i < 9; i++) {
            const joint = new T.Group();
            joint.name = id + '.tail.' + i;
            joint.userData.studioPick = { owner: id, region: 'Tail', property: key('length') };
            if (i === 0) {
              joint.position.copy(hips.worldToLocal(ctx.root.localToWorld(socket)));
              joint.position.y += 0.085;
              joint.position.z -= 0.035;
            } else joint.position.z = -length;
            const tuft = new T.Mesh(tailGeo, outer);
            const radius = width * (tail === 'brush' ? 0.18 + 0.085 * Math.sin((Math.PI * i) / 8) : 0.105) * (1 - (0.45 * i) / 8);
            tuft.position.z = -length * 0.5;
            tuft.scale.set(radius, radius, 0.72 * length);
            joint.add(tuft);
            parent.add(joint);
            parent = joint;
            chain.push(joint);
          }
        }
        const ears = (hasEars ? [-1, 1] : []).map((side) => {
          const pivot = new T.Group();
          group.add(pivot);
          const anchor = new T.Vector3(center.x + side * width * (folded ? 0.41 : 0.27), box.max.y - width * (folded ? 0.23 : 0.13), center.z);
          pivot.position.copy(head.worldToLocal(ctx.root.localToWorld(anchor)));
          const shell = new T.Mesh(geo, outer);
          shell.scale.set(width * 0.19, width * (folded ? 0.32 : 0.25), width * 0.105);
          shell.position.y = width * (folded ? -0.19 : 0.18);
          pivot.add(shell);
          const lining = new T.Mesh(geo, inner);
          lining.scale.copy(shell.scale).multiplyScalar(0.7);
          lining.position.copy(shell.position);
          lining.position.z = width * 0.04;
          pivot.add(lining);
          return { pivot, side };
        });
        const hair = outer.color.clone();
        const update = ({ customAnatomy: values, elapsedSeconds = 0 }) => {
          const read = (name, min, max, fallback) => {
            const value = values?.[key(name)];
            return Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
          };
          const tint = values?.[key('tint')];
          outer.color.copy(hair);
          if (tint === 'copper') outer.color.set('#b85b39');
          if (tint === 'snow') outer.color.set('#eee8e3');
          const length = (width * (tail === 'brush' ? 0.31 : 0.4) * read('length', 55, 155, 100)) / 100;
          const stiffness = read('stiffness', 0, 100, 0) / 100;
          for (const [i, joint] of chain.entries()) {
            // Use the absolute animation clock so scrubbing never accumulates rotation.
            joint.rotation.x = i === 0 ? -0.58 : read('curl', -60, 100, 30) * 0.0025;
            if (i) joint.position.z = -length;
            joint.children[0].position.z = -length / 2;
            joint.children[0].scale.z = length * 0.72;
            joint.rotation.y = ((0.065 * read('sway', 0, 150, 100)) / 100) * (1 - stiffness) * Math.sin(elapsedSeconds * 2.4 - i * 0.31);
          }
          for (const { pivot, side } of ears) {
            pivot.scale.setScalar(read('size', 60, 150, 100) / 100);
            pivot.rotation.z = (side * (folded ? 1 : -1) * read('tilt', 0, 50, 12) * Math.PI) / 180;
          }
        };
        update(ctx);
        return {
          update,
          dispose() {
            group.removeFromParent();
            chain[0]?.removeFromParent();
            tailGeo?.dispose();
            geo.dispose();
            outer.dispose();
            inner.dispose();
          },
        };
      },
    });
  }
  if (globalThis.__LIFESIM_MOD_API__) install(globalThis.__LIFESIM_MOD_API__);
  else (globalThis.__LIFESIM_PRELOADED_ADDONS__ ??= []).push(install);
})();
