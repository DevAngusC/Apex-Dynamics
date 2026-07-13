"use strict";

const ROUTES = new Set(["tuning", "telemetry-live", "telemetry-review"]);

function normalizeRoute(route) {
  if (route === "telemetry") return "telemetry-live";
  return ROUTES.has(route) ? route : null;
}

function routeTitle(route) {
  if (route === "telemetry-live") return "Apex Dynamics - 即時遙測";
  if (route === "telemetry-review") return "Apex Dynamics - 賽事回放";
  return "Apex Dynamics - 基礎調校";
}

function createViewRouter({
  getMainWindow,
  getTuningView,
  getTelemetryView,
  sendTo,
  initialRoute = "tuning",
  onRouteChanged = null
}) {
  let activeRoute = normalizeRoute(initialRoute) ?? "tuning";

  async function switchRoute(route) {
    const normalizedRoute = normalizeRoute(route);
    if (!normalizedRoute) {
      throw new Error("不支援的桌面頁面");
    }

    const mainWindow = getMainWindow();
    const tuningView = getTuningView();
    const telemetryView = getTelemetryView();
    if (!mainWindow || mainWindow.isDestroyed() || !tuningView || !telemetryView) {
      throw new Error("桌面視窗尚未建立");
    }

    activeRoute = normalizedRoute;
    const showTuning = activeRoute === "tuning";
    const activeView = showTuning ? tuningView : telemetryView;
    tuningView.setVisible(showTuning);
    telemetryView.setVisible(!showTuning);

    for (const webContents of [mainWindow.webContents, tuningView.webContents, telemetryView.webContents]) {
      sendTo(webContents, "app:route-changed", activeRoute);
    }

    mainWindow.setTitle(routeTitle(activeRoute));
    activeView.webContents?.focus?.();
    await onRouteChanged?.(activeRoute);
    return { page: activeRoute };
  }

  return {
    getActiveRoute: () => activeRoute,
    switchRoute
  };
}

module.exports = {
  createViewRouter,
  normalizeRoute,
  routeTitle
};
