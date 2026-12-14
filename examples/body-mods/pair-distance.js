// MIT. Install before opening Pair. No access to character records or files required.
(function () {
  function install(api) {
    if (!api.isModApiCompatible(1)) return;
    api.registerRig3DAttachmentHook({
      id: 'example.spacing',
      label: 'Rehearsal marks',
      mount() {},
      pairActions(a, b) {
        return [
          {
            id: 'marks',
            label: 'Rehearse 90 cm apart',
            connect(allowed) {
              let active = true;
              const ready = () => active && allowed(a) && allowed(b);
              if (!ready()) return null;
              return {
                step() {
                  if (!ready()) return 'Released';
                  return Math.round(a.position.distanceTo(b.position) * 100) + ' cm between roots';
                },
                correction() {
                  if (!ready()) return null;
                  const offset = b.position.clone().sub(a.position);
                  const target = offset.clone();
                  target.y = 0;
                  if (!target.lengthSq()) target.x = 1;
                  return target.setLength(0.9).sub(offset);
                },
                dispose() {
                  active = false;
                },
              };
            },
          },
        ];
      },
    });
  }
  if (globalThis.__LIFESIM_MOD_API__) install(globalThis.__LIFESIM_MOD_API__);
  else (globalThis.__LIFESIM_PRELOADED_ADDONS__ ??= []).push(install);
})();
