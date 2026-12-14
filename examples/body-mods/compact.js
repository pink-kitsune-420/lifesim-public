// MIT. A left-handed short teal bag on the existing canvas tote.
(function () {
  function install(api) {
    return api.studio?.registerHandlingProfile?.({
      version: 1,
      family: 'shoulder-bag',
      id: 'example.studio:compact',
      item: 'canvas-tote',
      color: '#148a84',
      trim: '#ffe095',
      hand: 'left',
      cut: 'tote',
      seconds: 2.2,
      width: 0.23,
      height: 0.17,
      strap: 0.22,
    });
  }
  const api = globalThis.__LIFESIM_MOD_API__;
  if (api) install(api);
  else (globalThis.__LIFESIM_PRELOADED_ADDONS__ ??= []).push(install);
})();
