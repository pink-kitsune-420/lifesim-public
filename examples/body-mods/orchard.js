// MIT. A right-handed plum market bag on the existing canvas tote.
(function () {
  function install(api) {
    return api.studio?.registerHandlingProfile?.({
      version: 1,
      family: 'shoulder-bag',
      id: 'example.orchard:market',
      item: 'canvas-tote',
      color: '#9b365c',
      trim: '#f3bd70',
      hand: 'right',
      cut: 'flap',
      seconds: 2.65,
      width: 0.31,
      height: 0.225,
      strap: 0.295,
    });
  }
  const api = globalThis.__LIFESIM_MOD_API__;
  if (api) install(api);
  else (globalThis.__LIFESIM_PRELOADED_ADDONS__ ??= []).push(install);
})();
