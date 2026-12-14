// MIT. A slower lift, taller crown and contrasting band on existing inventory.
(function () {
  function install(api) {
    return api.studio?.registerHandlingProfile?.({
      version: 1,
      family: 'headwear',
      id: 'example.harbour:watch-cap',
      item: 'knit-beanie',
      color: '#166478',
      trim: '#9df3de',
      seconds: 2.85,
      grip: 1.04,
      lift: 0.16,
      crown: 1.12,
      fold: 0.33,
    });
  }
  const api = globalThis.__LIFESIM_MOD_API__;
  if (api) install(api);
  else (globalThis.__LIFESIM_PRELOADED_ADDONS__ ??= []).push(install);
})();
