// MIT. A garment provider using the same controls, timeline and gestures as the built-in wardrobe.
(function () {
  const id = 'example.cape';
  const property = id + ':mantle';
  function install(api) {
    if (!api.isModApiCompatible(1)) return;
    api.registerAnatomyExtension({
      id,
      label: 'Travel clothes',
      description: 'A short amber cape. Use the Back view to pull the fabric.',
      fields: [
        {
          key: 'mantle',
          label: 'Travel cape',
          kind: 'select',
          defaultValue: 'worn',
          progression: true,
          options: [
            { id: 'worn', label: 'Worn' },
            { id: 'removed', label: 'Removed' },
          ],
          studio: {
            garment: 'fabric',
            wearable: {
              version: 1,
              layer: 30,
              slots: ['back'],
              covers: ['back'],
              mounts: [{ cut: 'short', sockets: ['chest', 'lUpperArm', 'rUpperArm', 'hips'] }],
            },
            region: 'Outfit',
            share: true,
            affects: ['attachment'],
            keywords: ['cloak', 'outerwear'],
          },
        },
      ],
    });
    api.registerRig3DAttachmentHook({
      id,
      label: 'Travel cape',
      garmentFitIndependent: true,
      mount(ctx) {
        const { THREE: T, palette, bonesByName: b } = ctx;
        if (!ctx.registerGarment || palette.dressState !== 'clothed' || ctx.customAnatomy?.[property] === 'removed' || !b.chest) return;
        if (ctx.garmentMount && !ctx.garmentMount(property)) return;
        const joint = (name) => b[name].getWorldPosition(new T.Vector3());
        const shoulders = joint('lUpperArm').distanceTo(joint('rUpperArm'));
        const length = joint('chest').distanceTo(joint('hips')) * 1.24;
        const cloth = new T.PlaneGeometry(1, 1, 20, 24);
        const pos = cloth.getAttribute('position');
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i),
            t = 0.5 - pos.getY(i);
          const curve = 0.075 * x * x - 0.056 * t + 0.013 * Math.cos(8 * Math.PI * x) * t;
          pos.setXYZ(i, -x * shoulders * (0.85 + 0.65 * t), -length * t - 0.065 * x * x, curve);
        }
        cloth.computeVertexNormals();
        const mat = new T.MeshStandardMaterial({ color: 0xd57b35, roughness: 0.95, side: T.DoubleSide });
        const mesh = new T.Mesh(cloth, mat);
        mesh.name = 'example.cape.mantle';
        mesh.position.set(0, 0.08, -0.105 * (ctx.bodyScaleXZ ?? 1));
        b.chest.add(mesh);
        const remove = ctx.registerGarment(mesh, property, { radius: 0.15, travel: 0.075, secondary: 'back' });
        // Rotational spring driven by the wearer's actual acceleration.
        // Keep the shoulder seam fixed and damp the trailing panel.
        const previous = new T.Vector3(),
          local = new T.Vector3(),
          rotation = new T.Quaternion();
        let pitch = 0.12,
          roll = 0,
          dp = 0,
          dr = 0;
        mesh.rotation.x = pitch;
        return {
          update({ dtSeconds: dt, hipsVelocity }) {
            if (ctx.fabricMotionEnabled?.() === false || dt > 0.2) {
              dp = dr = roll = 0;
              pitch = 0.12;
              previous.copy(hipsVelocity);
              mesh.rotation.set(pitch, 0, 0);
              return;
            }
            if (dt <= 0) return;
            local.copy(hipsVelocity).sub(previous).divideScalar(dt).clampLength(0, 9);
            previous.copy(hipsVelocity);
            local.applyQuaternion(b.chest.getWorldQuaternion(rotation).invert());
            for (let left = Math.min(dt, 0.08); left > 0;) {
              const h = Math.min(left, 1 / 120);
              dp += h * (48 * (0.12 - pitch) - 7 * dp + local.z * 1.6);
              dr += h * (-38 * roll - 6 * dr - local.x);
              pitch = T.MathUtils.clamp(pitch + h * dp, 0.04, 0.55);
              roll = T.MathUtils.clamp(roll + h * dr, -0.24, 0.24);
              left -= h;
            }
            mesh.rotation.set(pitch, 0, roll);
          },
          dispose() {
            remove();
            mesh.removeFromParent();
            cloth.dispose();
            mat.dispose();
          },
        };
      },
    });
  }
  if (globalThis.__LIFESIM_MOD_API__) install(globalThis.__LIFESIM_MOD_API__);
  else (globalThis.__LIFESIM_PRELOADED_ADDONS__ ??= []).push(install);
})();
