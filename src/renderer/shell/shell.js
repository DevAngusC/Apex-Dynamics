"use strict";

const telemetryApi = window.fh6Telemetry;
const desktopApi = window.fh6Desktop;

const elements = {
  header: document.querySelector("#appHeader"),
  navButtons: Array.from(document.querySelectorAll("[data-route]")),
  controlDeviceSelect: document.querySelector("#globalControlDeviceSelect"),
  vehicleStatus: document.querySelector("#vehicleStatus"),
  connectionStatus: document.querySelector("#connectionStatus"),
  recordingStatus: document.querySelector("#recordingStatus"),
  uiSettingsButton: document.querySelector("#uiSettingsButton"),
  themeToggle: document.querySelector("#themeToggle")
};

for (const button of elements.navButtons) {
  button.addEventListener("click", () => desktopApi.navigate(button.dataset.route));
}

elements.themeToggle.addEventListener("change", async () => {
  const theme = elements.themeToggle.checked ? "dark" : "light";
  applyTheme(theme);
  await desktopApi.setTheme(theme);
});

elements.uiSettingsButton.addEventListener("click", () => desktopApi.openUiSettings());

elements.controlDeviceSelect.addEventListener("change", async () => {
  const controlDevice = elements.controlDeviceSelect.value === "controller" ? "controller" : "wheel";
  elements.controlDeviceSelect.disabled = true;
  try {
    await desktopApi.setControlDevice(controlDevice);
  } finally {
    elements.controlDeviceSelect.disabled = false;
  }
});

desktopApi.onRouteChange(setActiveRoute);
desktopApi.onThemeChange(applyTheme);
desktopApi.onUiSettingsChange(applyUiSettings);
desktopApi.onControlDeviceChange(applyControlDevice);
telemetryApi.onStatus(renderTelemetryStatus);
desktopApi.onVehicleContextChange(renderVehicleContext);

Promise.all([
  desktopApi.getTheme(),
  desktopApi.getControlDevice(),
  telemetryApi.getState(),
  desktopApi.getVehicleContext(),
  desktopApi.getUiSettings()
])
  .then(([theme, controlDevice, telemetryState, vehicleContext, uiSettings]) => {
    applyTheme(theme ?? "dark");
    applyUiSettings(uiSettings);
    applyControlDevice(controlDevice);
    renderTelemetryStatus(telemetryState);
    renderVehicleContext(vehicleContext);
  })
  .catch(() => {
    setStatus(elements.connectionStatus, "狀態讀取失敗", "error");
  });

const headerObserver = new ResizeObserver(() => {
  desktopApi.setShellHeight(Math.ceil(elements.header.getBoundingClientRect().height));
});
headerObserver.observe(elements.header);

function setActiveRoute(route) {
  for (const button of elements.navButtons) {
    const active = button.dataset.route === route;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-selected", String(active));
  }
}

function applyTheme(theme) {
  const normalized = theme === "light" ? "light" : "dark";
  const isDark = normalized === "dark";
  document.body.dataset.theme = normalized;
  elements.themeToggle.checked = isDark;
  const label = isDark ? "切換淺色模式" : "切換深色模式";
  elements.themeToggle.setAttribute("aria-label", label);
  elements.themeToggle.closest(".theme-toggle")?.setAttribute("title", label);
}

function applyControlDevice(controlDevice) {
  elements.controlDeviceSelect.value = controlDevice === "controller" ? "controller" : "wheel";
}

function applyUiSettings(settings) {
  const scale = Math.round(Number(settings?.scale ?? 0.9) * 100);
  elements.uiSettingsButton.textContent = `介面 ${scale}%`;
  elements.uiSettingsButton.title = `介面 ${scale}% · ${densityLabel(settings?.density)} · 點擊調整`;
  document.body.dataset.density = settings?.density ?? "compact";
}

function densityLabel(density) {
  return { compact: "緊湊", standard: "標準", comfortable: "寬鬆" }[density] ?? "緊湊";
}

function renderTelemetryStatus(state) {
  if (!state) return;
  const listener = state.listener ?? state;
  const connection = listener.connectionState ?? (listener.listening ? "waiting" : "idle");
  const connectionLabels = {
    idle: "未監聽",
    waiting: "等待 FH6",
    receiving: "正在接收",
    stale: "資料中斷"
  };
  setStatus(
    elements.connectionStatus,
    connectionLabels[connection] ?? connectionLabels.idle,
    connection === "receiving" ? "on" : connection === "idle" ? "" : connection === "stale" ? "error" : "waiting"
  );

  const recording = state.autoRecord?.state ?? (state.recording ? "recording" : "idle");
  const recordingLabels = {
    idle: "自動錄製待命",
    off: "自動錄製關閉",
    waiting: "等待賽事",
    candidate: "確認賽事",
    starting: "開始錄製",
    recording: "錄製中",
    grace: "短暫中斷",
    merging: "等待合併",
    saving: "整理賽事"
  };
  setStatus(
    elements.recordingStatus,
    recordingLabels[recording] ?? recordingLabels.idle,
    recording === "recording" ? "on" : ["waiting", "candidate", "starting", "grace", "merging", "saving"].includes(recording) ? "waiting" : ""
  );
}

function renderVehicleContext(context) {
  if (!context?.observedVehicle) {
    setStatus(elements.vehicleStatus, "未偵測車輛", "");
    elements.vehicleStatus.title = "開始接收 FH6 Data Out 後會辨識目前車輛";
    return;
  }
  const labels = {
    exact: context.linkedProfile?.hasAppliedTune ? `${context.linkedProfile.name} · 已綁定` : `${context.linkedProfile?.name ?? "配置"} · 未確認調校`,
    "build-mismatch": "同車型 · 改裝不符",
    ambiguous: "多個配置 · 請確認",
    unknown: `未連結 ${context.observedLabel}`,
    unavailable: "未偵測車輛"
  };
  const tone = context.matchStatus === "exact" ? "on" : context.matchStatus === "build-mismatch" ? "error" : "waiting";
  setStatus(elements.vehicleStatus, labels[context.matchStatus] ?? labels.unknown, tone);
  elements.vehicleStatus.title = `${context.observedLabel} · ${labels[context.matchStatus] ?? labels.unknown}`;
}

function setStatus(element, text, tone) {
  element.textContent = text;
  element.classList.toggle("is-on", tone === "on");
  element.classList.toggle("is-waiting", tone === "waiting");
  element.classList.toggle("is-error", tone === "error");
}
