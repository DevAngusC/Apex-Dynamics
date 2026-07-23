"use strict";

(() => {
  const desktopApi = window.fh6Desktop;
  const viewName = document.body.dataset.appView || "unknown";
  const themeListeners = new Set();
  const uiSettingsListeners = new Set();
  const routeListeners = new Set();
  const activeListeners = new Set();
  const renderQueue = new Map();
  let renderFrameId = null;
  let currentTheme = document.body.dataset.theme === "light" ? "light" : "dark";
  let currentUiSettings = {
    scale: 0.9,
    density: "compact",
    helpMode: "hover",
    widgetLayouts: {
      live: { order: [], hidden: [], sizes: {}, dimensions: {}, fields: {} },
      review: { order: [], hidden: [], sizes: {}, dimensions: {}, fields: {} }
    }
  };
  let currentRoute = null;
  let active = true;

  function routeMatchesView(route) {
    if (!route) return true;
    if (viewName === "tuning") return route === "tuning";
    if (viewName === "telemetry") return route === "telemetry-live" || route === "telemetry-review";
    return true;
  }

  function applyTheme(theme) {
    currentTheme = theme === "light" ? "light" : "dark";
    document.body.dataset.theme = currentTheme;
    for (const listener of themeListeners) listener(currentTheme);
  }

  function applyUiSettings(settings) {
    currentUiSettings = {
      ...currentUiSettings,
      ...(settings ?? {}),
      widgetLayouts: {
        live: settings?.widgetLayouts?.live ?? currentUiSettings.widgetLayouts.live,
        review: settings?.widgetLayouts?.review ?? currentUiSettings.widgetLayouts.review
      }
    };
    document.body.dataset.density = currentUiSettings.density;
    document.body.dataset.helpMode = currentUiSettings.helpMode;
    for (const listener of uiSettingsListeners) listener(currentUiSettings);
  }

  function applyRoute(route) {
    currentRoute = route;
    const nextActive = routeMatchesView(route);
    document.body.dataset.activeView = String(nextActive);
    for (const listener of routeListeners) listener(route);
    if (nextActive !== active) {
      active = nextActive;
      for (const listener of activeListeners) listener(active, route);
    }
  }

  function scheduleRender(key, callback) {
    if (!active || typeof callback !== "function") return;
    renderQueue.set(key, callback);
    if (renderFrameId !== null) return;
    renderFrameId = window.requestAnimationFrame(() => {
      renderFrameId = null;
      const callbacks = [...renderQueue.values()];
      renderQueue.clear();
      for (const render of callbacks) render();
    });
  }

  function subscribe(listeners, callback, initialValue) {
    if (typeof callback !== "function") return () => {};
    listeners.add(callback);
    callback(initialValue);
    return () => listeners.delete(callback);
  }

  desktopApi?.onThemeChange?.(applyTheme);
  desktopApi?.onUiSettingsChange?.(applyUiSettings);
  desktopApi?.onRouteChange?.(applyRoute);

  const ready = Promise.all([
    desktopApi?.getTheme?.().catch(() => currentTheme) ?? Promise.resolve(currentTheme),
    desktopApi?.getUiSettings?.().catch(() => currentUiSettings) ?? Promise.resolve(currentUiSettings)
  ]).then(([theme, uiSettings]) => {
    applyTheme(theme);
    applyUiSettings(uiSettings);
    return { theme: currentTheme, uiSettings: currentUiSettings };
  });

  window.fh6ViewRuntime = Object.freeze({
    get active() {
      return active;
    },
    get route() {
      return currentRoute;
    },
    get theme() {
      return currentTheme;
    },
    get uiSettings() {
      return currentUiSettings;
    },
    onActiveChange: (callback) => subscribe(activeListeners, callback, active),
    onRouteChange: (callback) => subscribe(routeListeners, callback, currentRoute),
    onThemeChange: (callback) => subscribe(themeListeners, callback, currentTheme),
    onUiSettingsChange: (callback) => subscribe(uiSettingsListeners, callback, currentUiSettings),
    ready,
    scheduleRender
  });
})();
