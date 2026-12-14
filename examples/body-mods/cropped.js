// MIT. This short, open cut reuses denim jacket inventory and the host lining.
(function () {
  function install(api) {
    if (!api.studio?.registerOuterwearPath) return;
    return api.studio.registerOuterwearPath({
      version: 1,
      style: 'example.denim:bolero',
      item: 'denim-jacket',
      name: 'bolero',
      cut: 'cropped',
      closure: 'open',
      seconds: 1.9,
      reach: 0.36,
      fold: 0.76,
      sleeve: 0.48,
      gripHeight: -0.2,
      gripDepth: 0.52,
    });
  }
  const api = globalThis.__LIFESIM_MOD_API__;
  if (api) install(api);
  else (globalThis.__LIFESIM_PRELOADED_ADDONS__ ??= []).push(install);
})();
