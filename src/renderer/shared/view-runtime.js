"use strict";

(() => {
  const desktopApi = window.fh6Desktop;
  const viewName = document.body.dataset.appView || "unknown";
  const themeListeners = new Set();
  const routeListeners = new Set();
  const activeListeners = new Set();
  const renderQueue = new Map();
  let renderFrameId = null;
  let currentTheme = document.body.dataset.theme === "light" ? "light" : "dark";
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
  desktopApi?.onRouteChange?.(applyRoute);

  const ready = desktopApi?.getTheme?.()
    .then((theme) => applyTheme(theme))
    .catch(() => applyTheme(currentTheme)) ?? Promise.resolve(currentTheme);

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
    onActiveChange: (callback) => subscribe(activeListeners, callback, active),
    onRouteChange: (callback) => subscribe(routeListeners, callback, currentRoute),
    onThemeChange: (callback) => subscribe(themeListeners, callback, currentTheme),
    ready,
    scheduleRender
  });
})();
