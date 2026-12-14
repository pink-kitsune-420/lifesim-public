// MIT. Independent provider. Equipping the roll may also require putting on
// a shirt and a pack, and stowing an existing back piece at the same depth.
(function () {
  const id = 'example.trail';
  const pack = id + ':pack',
    roll = id + ':roll';
  function piece(key, label, layer, slots, requires) {
    return {
      key,
      label,
      kind: 'select',
      defaultValue: 'removed',
      progression: true,
      options: [
        { id: 'worn', label: 'Worn' },
        { id: 'removed', label: 'Removed' },
      ],
      studio: {
        garment: 'rigid',
        region: 'Outfit',
        share: true,
        affects: ['attachment'],
        keywords: ['gear', 'camping', 'backpack'],
        wearable: {
          version: 1,
          layer,
          slots,
          requires,
          covers: ['back'],
          symmetry: 'center',
          mounts: [
            { cut: 'high', sockets: ['packAnchor'] },
            { cut: 'standard', sockets: ['chest', 'lUpperArm', 'rUpperArm', 'hips'] },
          ],
        },
      },
    };
  }
  function install(api) {
    if (!api.isModApiCompatible(1)) return;
    api.registerAnatomyExtension({
      id,
      label: 'Trail gear',
      description: 'Use Clothing → Layers to swap gear.',
      fields: [piece('pack', 'Trail pack', 30, ['back', 'shoulders'], ['lifesim.look.topLayer']), piece('roll', 'Bedroll', 40, ['pack-top'], [pack])],
    });
    api.registerRig3DAttachmentHook({
      id,
      label: 'Trail pack',
      garmentFitIndependent: true,
      mount(ctx) {
        const mount = ctx.garmentMount?.(pack);
        if (!mount || !ctx.registerGarment || ctx.palette.dressState !== 'clothed') return;
        const { THREE: T, bonesByName: b } = ctx;
        const anchor = b[mount.sockets[0]];
        const joint = (name) => b[name].getWorldPosition(new T.Vector3());
        const width = joint('lUpperArm').distanceTo(joint('rUpperArm'));
        const height = joint('chest').distanceTo(joint('hips'));
        const frame = new T.Group();
        frame.name = 'example.trail.pack';
        frame.position.set(0, mount.cut === 'high' ? 0 : 0.03, -0.12 * (ctx.bodyScaleXZ ?? 1));
        frame.scale.set(width, height, width);
        anchor.add(frame);
        const canvas = new T.MeshStandardMaterial({ color: 0x237775, roughness: 0.95 });
        const seam = new T.MeshStandardMaterial({ color: 0x143c40, roughness: 0.92 });
        const leather = new T.MeshStandardMaterial({ color: 0xa95930, roughness: 0.77 });
        const brass = new T.MeshStandardMaterial({ color: 0xf1b860, metalness: 0.32, roughness: 0.58 });
        const wool = new T.MeshStandardMaterial({ color: 0xe39b43, roughness: 0.95 });
        const remove = [];
        function add(property, geo, mat, x, y, z) {
          const mesh = new T.Mesh(geo, mat);
          mesh.name = property;
          mesh.position.set(x, y, z);
          frame.add(mesh);
          remove.push(ctx.registerGarment(mesh, property, { rigid: true }));
          return mesh;
        }
        // Soft corners using the same small rounded rectangle for each pocket.
        function pocket(w, h, depth, y, z, mat) {
          const shape = new T.Shape();
          const x = -w / 2,
            low = -h / 2,
            high = h / 2,
            r = Math.min(0.07, h / 3);
          shape.moveTo(x + r, low);
          shape.lineTo(-x - r, low);
          shape.quadraticCurveTo(-x, low, -x, low + r);
          shape.lineTo(-x, high - r);
          shape.quadraticCurveTo(-x, high, -x - r, high);
          shape.lineTo(x + r, high);
          shape.quadraticCurveTo(x, high, x, high - r);
          shape.lineTo(x, low + r);
          shape.quadraticCurveTo(x, low, x + r, low);
          add(
            pack,
            new T.ExtrudeGeometry(shape, { depth, bevelSegments: 3, bevelThickness: 0.022, bevelSize: 0.02, curveSegments: 4 }),
            mat,
            0,
            y,
            z,
          );
        }
        pocket(0.62, 0.76, 0.29, -0.32, -0.26, canvas);
        pocket(0.65, 0.25, 0.3, -0.1, -0.3, seam);
        pocket(0.49, 0.22, 0.08, -0.52, -0.365, seam);
        for (const side of [-1, 1]) {
          const x = 0.19 * side;
          add(pack, new T.BoxGeometry(0.065, 0.395, 0.039), leather, x, -0.165, -0.338);
          add(pack, new T.BoxGeometry(0.09, 0.066, 0.048), brass, x, -0.291, -0.363);
          const path = new T.CatmullRomCurve3([
            new T.Vector3(x, 0.01, -0.1),
            new T.Vector3(0.32 * side, 0.11, 0.14),
            new T.Vector3(0.34 * side, 0.04, 0.36),
            new T.Vector3(0.3 * side, -0.26, 0.5),
            new T.Vector3(0.35 * side, -0.53, 0.24),
            new T.Vector3(0.28 * side, -0.58, -0.05),
          ]);
          add(pack, new T.TubeGeometry(path, 22, 0.034, 8, false), leather, 0, 0, 0);
        }
        if (ctx.garmentMount(roll)) {
          for (const [x, len, r, mat] of [
            [0, 0.86, 0.121, wool],
            [-0.23, 0.056, 0.13, leather],
            [0.23, 0.056, 0.13, leather],
          ]) {
            add(roll, new T.CylinderGeometry(r, r, len, 24), mat, x, 0.157, -0.17).rotation.z = Math.PI / 2;
          }
        }
        return {
          dispose() {
            remove.forEach((fn) => fn());
            frame.removeFromParent();
            frame.children.forEach((mesh) => mesh.geometry.dispose());
            for (const mat of [canvas, seam, leather, brass, wool]) mat.dispose();
          },
        };
      },
    });
  }
  if (globalThis.__LIFESIM_MOD_API__) install(globalThis.__LIFESIM_MOD_API__);
  else (globalThis.__LIFESIM_PRELOADED_ADDONS__ ??= []).push(install);
})();
