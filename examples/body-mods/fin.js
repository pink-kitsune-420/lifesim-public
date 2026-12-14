// MIT. A control-only extension. See docs/STUDIO.md.
(globalThis.__LIFESIM_PRELOADED_ADDONS__ ??= []).push((api) => {
  if (!api.isModApiCompatible(1)) return;
  api.registerAnatomyExtension({
    id: 'example.fin',
    label: 'Fin controls',
    fields: [
      {
        key: 'length',
        label: 'Fin length',
        kind: 'slider',
        min: 20,
        max: 140,
        step: 1,
        unit: 'pct',
        defaultValue: 80,
        progression: true,
        studio: { region: 'Back', keywords: ['dorsal'], share: true, affects: ['attachment'] },
      },
    ],
    studioPresets: [{ label: 'Short fin', values: { length: 45 } }],
  });
});
