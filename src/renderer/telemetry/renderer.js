"use strict";

const api = window.fh6Telemetry;
const desktopApi = window.fh6Desktop;
const viewRuntime = window.fh6ViewRuntime;

const WHEEL_FIELDS = [
  ["tireTempC", "胎面溫度", "C", 1],
  ["combinedSlip", "綜合滑移", "", 2],
  ["slipRatio", "滑移率", "", 2],
  ["slipAngle", "滑移角", "", 2],
  ["rotationSpeed", "輪速", "rad/s", 1],
  ["onRumbleStrip", "路肩", "", 0, "boolean"],
  ["puddleDepth", "積水深度", "", 2],
  ["surfaceRumble", "路面震動", "", 2],
  ["suspensionTravelMeters", "懸吊行程", "m", 3],
  ["suspensionTravelNormalized", "行程負載", "", 2]
];

const MAP_METRICS = new Set(["speed", "throttle", "brake", "line"]);
const CURRENT_SUMMARY_SCHEMA = "fh6-tune-helper.telemetry.summary.v5";
const WIDGET_DEFAULTS = Object.freeze({
  live: {
    order: ["live-core", "live-data", "live-wheels"],
    sizes: {
      "live-core": "wide",
      "live-data": "wide",
      "live-wheels": "wide"
    },
    dimensions: {
      "live-core": { columns: 12, minColumns: 3, minHeight: 96 },
      "live-data": { columns: 12, minColumns: 4, minHeight: 260 },
      "live-wheels": { columns: 12, minColumns: 4, minHeight: 240 }
    }
  },
  review: {
    order: ["review-sessions", "review-details", "review-analysis"],
    sizes: {
      "review-sessions": "standard",
      "review-details": "standard",
      "review-analysis": "wide"
    },
    dimensions: {
      "review-sessions": { columns: 3, minColumns: 2, minHeight: 260 },
      "review-details": { columns: 3, minColumns: 3, minHeight: 300 },
      "review-analysis": { columns: 6, minColumns: 4, minHeight: 360 }
    }
  }
});
const WIDGET_SIZES = ["compact", "standard", "wide"];
const TUNE_DISPLAY_FIELDS = [
  ["tireFront", "前胎壓", "BAR", 0.0689476],
  ["tireRear", "後胎壓", "BAR", 0.0689476],
  ["finalDrive", "終傳比", ""],
  ["camberFront", "前外傾角", "°"],
  ["camberRear", "後外傾角", "°"],
  ["arbFront", "前防傾桿", ""],
  ["arbRear", "後防傾桿", ""],
  ["springFront", "前彈簧", ""],
  ["springRear", "後彈簧", ""],
  ["reboundFront", "前回彈", ""],
  ["reboundRear", "後回彈", ""],
  ["bumpFront", "前壓縮", ""],
  ["bumpRear", "後壓縮", ""],
  ["aeroFront", "前空力", ""],
  ["aeroRear", "後空力", ""]
];

const elements = {
  appAlert: document.querySelector("#appAlert"),
  appAlertMessage: document.querySelector("#appAlertMessage"),
  dismissAlertButton: document.querySelector("#dismissAlertButton"),
  liveMode: document.querySelector("#liveMode"),
  reviewMode: document.querySelector("#reviewMode"),
  portInput: document.querySelector("#portInput"),
  startListenerButton: document.querySelector("#startListenerButton"),
  stopListenerButton: document.querySelector("#stopListenerButton"),
  autoRecordToggle: document.querySelector("#autoRecordToggle"),
  telemetryProfileSelect: document.querySelector("#telemetryProfileSelect"),
  attachTelemetryProfileButton: document.querySelector("#attachTelemetryProfileButton"),
  detachTelemetryProfileButton: document.querySelector("#detachTelemetryProfileButton"),
  telemetryLinkStatus: document.querySelector("#telemetryLinkStatus"),
  runObservedVehicle: document.querySelector("#runObservedVehicle"),
  runLinkedProfile: document.querySelector("#runLinkedProfile"),
  runLinkedRevision: document.querySelector("#runLinkedRevision"),
  runMonitoringState: document.querySelector("#runMonitoringState"),
  refreshSessionsButton: document.querySelector("#refreshSessionsButton"),
  sessionSearchInput: document.querySelector("#sessionSearchInput"),
  sessionVisibilityFilter: document.querySelector("#sessionVisibilityFilter"),
  storageSummary: document.querySelector("#storageSummary"),
  reviewNameInput: document.querySelector("#reviewNameInput"),
  saveSessionNameButton: document.querySelector("#saveSessionNameButton"),
  archiveSessionButton: document.querySelector("#archiveSessionButton"),
  optimizeSessionButton: document.querySelector("#optimizeSessionButton"),
  deleteSessionButton: document.querySelector("#deleteSessionButton"),
  sessionList: document.querySelector("#sessionList"),
  historyMeta: document.querySelector("#historyMeta"),
  loadedSessionMeta: document.querySelector("#loadedSessionMeta"),
  openFolderButton: document.querySelector("#openFolderButton"),
  contextVehicleValue: document.querySelector("#contextVehicleValue"),
  contextObservedVehicleValue: document.querySelector("#contextObservedVehicleValue"),
  contextVehicleMatchValue: document.querySelector("#contextVehicleMatchValue"),
  contextTuneRevisionValue: document.querySelector("#contextTuneRevisionValue"),
  contextQualityValue: document.querySelector("#contextQualityValue"),
  contextSizeValue: document.querySelector("#contextSizeValue"),
  tuningContextStatus: document.querySelector("#tuningContextStatus"),
  tuningContextValues: document.querySelector("#tuningContextValues"),
  sessionProfileSelect: document.querySelector("#sessionProfileSelect"),
  linkSessionProfileButton: document.querySelector("#linkSessionProfileButton"),
  trackNameInput: document.querySelector("#trackNameInput"),
  testPurposeInput: document.querySelector("#testPurposeInput"),
  sessionNotesInput: document.querySelector("#sessionNotesInput"),
  modificationDirectionInput: document.querySelector("#modificationDirectionInput"),
  saveSessionReviewButton: document.querySelector("#saveSessionReviewButton"),
  packetsValue: document.querySelector("#packetsValue"),
  decodedValue: document.querySelector("#decodedValue"),
  errorsValue: document.querySelector("#errorsValue"),
  lastPacketValue: document.querySelector("#lastPacketValue"),
  speedValue: document.querySelector("#speedValue"),
  rpmValue: document.querySelector("#rpmValue"),
  rpmPctValue: document.querySelector("#rpmPctValue"),
  gearValue: document.querySelector("#gearValue"),
  throttleValue: document.querySelector("#throttleValue"),
  brakeValue: document.querySelector("#brakeValue"),
  clutchValue: document.querySelector("#clutchValue"),
  handbrakeValue: document.querySelector("#handbrakeValue"),
  steerValue: document.querySelector("#steerValue"),
  drivingLineValue: document.querySelector("#drivingLineValue"),
  aiBrakeValue: document.querySelector("#aiBrakeValue"),
  powerValue: document.querySelector("#powerValue"),
  torqueValue: document.querySelector("#torqueValue"),
  boostValue: document.querySelector("#boostValue"),
  fuelValue: document.querySelector("#fuelValue"),
  lapRaceValue: document.querySelector("#lapRaceValue"),
  currentLapValue: document.querySelector("#currentLapValue"),
  bestLastLapValue: document.querySelector("#bestLastLapValue"),
  raceTimeValue: document.querySelector("#raceTimeValue"),
  distanceValue: document.querySelector("#distanceValue"),
  carClassValue: document.querySelector("#carClassValue"),
  drivetrainValue: document.querySelector("#drivetrainValue"),
  latLongGValue: document.querySelector("#latLongGValue"),
  verticalGValue: document.querySelector("#verticalGValue"),
  velocityValue: document.querySelector("#velocityValue"),
  angularVelocityValue: document.querySelector("#angularVelocityValue"),
  yawValue: document.querySelector("#yawValue"),
  pitchRollValue: document.querySelector("#pitchRollValue"),
  sampleCountValue: document.querySelector("#sampleCountValue"),
  folderValue: document.querySelector("#folderValue"),
  findingsList: document.querySelector("#findingsList"),
  replayMeta: document.querySelector("#replayMeta"),
  lapSelect: document.querySelector("#lapSelect"),
  replaySlider: document.querySelector("#replaySlider"),
  playReplayButton: document.querySelector("#playReplayButton"),
  previousEventButton: document.querySelector("#previousEventButton"),
  nextEventButton: document.querySelector("#nextEventButton"),
  playbackSpeedSelect: document.querySelector("#playbackSpeedSelect"),
  eventMarkers: document.querySelector("#eventMarkers"),
  eventMarkerEmpty: document.querySelector("#eventMarkerEmpty"),
  replayStartLabel: document.querySelector("#replayStartLabel"),
  replayEndLabel: document.querySelector("#replayEndLabel"),
  trackAnalysis: document.querySelector("#trackAnalysis"),
  trackAnalysisScope: document.querySelector("#trackAnalysisScope"),
  trackBalanceValue: document.querySelector("#trackBalanceValue"),
  dominantCornerValue: document.querySelector("#dominantCornerValue"),
  cornerCountsValue: document.querySelector("#cornerCountsValue"),
  trackConfidenceValue: document.querySelector("#trackConfidenceValue"),
  elevationCanvas: document.querySelector("#elevationCanvas"),
  elevationEmptyState: document.querySelector("#elevationEmptyState"),
  elevationValue: document.querySelector("#elevationValue"),
  slopeValue: document.querySelector("#slopeValue"),
  currentFrameLabel: document.querySelector("#currentFrameLabel"),
  dataPanelTitle: document.querySelector("#dataPanelTitle"),
  sourceModeLabel: document.querySelector("#sourceModeLabel"),
  mapTitle: document.querySelector("#mapTitle"),
  mapFocusStatus: document.querySelector("#mapFocusStatus"),
  mapFocusSelect: document.querySelector("#mapFocusSelect"),
  resetMapViewButton: document.querySelector("#resetMapViewButton"),
  trackCanvas: document.querySelector("#trackCanvas"),
  mapMetricButtons: Array.from(document.querySelectorAll("[data-map-metric]")),
  routeEmptyState: document.querySelector("#routeEmptyState"),
  channelAvailability: document.querySelector("#channelAvailability"),
  messageLog: document.querySelector("#messageLog"),
  quickSpeedValue: document.querySelector("#quickSpeedValue"),
  quickGearValue: document.querySelector("#quickGearValue"),
  quickRpmValue: document.querySelector("#quickRpmValue"),
  quickThrottleValue: document.querySelector("#quickThrottleValue"),
  quickBrakeValue: document.querySelector("#quickBrakeValue"),
  quickLatGValue: document.querySelector("#quickLatGValue"),
  quickLapDeltaValue: document.querySelector("#quickLapDeltaValue"),
  quickWheelValue: document.querySelector("#quickWheelValue"),
  gripCanvas: document.querySelector("#gripCanvas"),
  gripVectorLabel: document.querySelector("#gripVectorLabel"),
  inputTraceCanvas: document.querySelector("#inputTraceCanvas"),
  balanceLabel: document.querySelector("#balanceLabel"),
  balanceCursor: document.querySelector("#balanceCursor"),
  balanceInterpretation: document.querySelector("#balanceInterpretation"),
  detailTabButtons: Array.from(document.querySelectorAll("[data-detail-tab]")),
  detailPanels: Array.from(document.querySelectorAll("[data-detail-panel]")),
  qualityConfidenceValue: document.querySelector("#qualityConfidenceValue"),
  qualityMovingValue: document.querySelector("#qualityMovingValue"),
  qualityRateValue: document.querySelector("#qualityRateValue"),
  qualityEventsValue: document.querySelector("#qualityEventsValue"),
  widgetWorkspaceLabel: document.querySelector("#widgetWorkspaceLabel"),
  widgetLayoutStatus: document.querySelector("#widgetLayoutStatus"),
  hiddenWidgetTray: document.querySelector("#hiddenWidgetTray"),
  resetCurrentLayoutButton: document.querySelector("#resetCurrentLayoutButton"),
  editLayoutButton: document.querySelector("#editLayoutButton"),
  widgetFieldDialog: document.querySelector("#widgetFieldDialog"),
  widgetFieldDialogTitle: document.querySelector("#widgetFieldDialogTitle"),
  widgetFieldList: document.querySelector("#widgetFieldList"),
  showAllWidgetFieldsButton: document.querySelector("#showAllWidgetFieldsButton"),
  hideAllWidgetFieldsButton: document.querySelector("#hideAllWidgetFieldsButton"),
  resetWidgetFieldsButton: document.querySelector("#resetWidgetFieldsButton"),
  autoWidgetHeightButton: document.querySelector("#autoWidgetHeightButton")
};

const wheelCards = Array.from(document.querySelectorAll(".wheel-card"));
const widgetElements = Array.from(document.querySelectorAll("[data-widget-id]"));
const state = {
  mode: "live",
  recording: false,
  currentSessionId: null,
  currentSessionDirectory: null,
  sessions: [],
  loadedSessionId: null,
  loadedSession: null,
  replay: null,
  selectedLap: "all",
  selectedFrameIndex: 0,
  mapMetric: "speed",
  latestLiveFrame: null,
  liveFrames: [],
  viewActive: true,
  findings: [],
  playbackTimer: null,
  sessionSearch: "",
  visibilityFilter: "active",
  vehicleProfiles: [],
  revisionTargets: [],
  vehicleContext: null,
  telemetryProfileLink: null,
  changingTelemetryLink: false,
  listening: false,
  inputTrace: [],
  mapView: createFullMapView(),
  cornerSegments: [],
  uiSettings: {
    scale: 0.9,
    density: "compact",
    helpMode: "hover",
    widgetLayouts: {
      live: { order: [], hidden: [], sizes: {}, dimensions: {}, fields: {} },
      review: { order: [], hidden: [], sizes: {}, dimensions: {}, fields: {} }
    }
  },
  layoutEditing: false,
  draggedWidgetId: null,
  resizingWidget: null,
  fieldDialogWidgetId: null
};

buildWheelCards();
initializeWidgetEditor();
renderReplayEmpty();
renderQuality(null);
refreshSessions();
refreshVehicleProfiles();
elements.refreshSessionsButton.addEventListener("click", refreshSessions);
elements.sessionSearchInput.addEventListener("input", () => {
  state.sessionSearch = elements.sessionSearchInput.value.trim().toLowerCase();
  renderSessionList();
});
elements.sessionVisibilityFilter.addEventListener("change", () => {
  state.visibilityFilter = elements.sessionVisibilityFilter.value;
  renderSessionList();
});
elements.dismissAlertButton.addEventListener("click", () => elements.appAlert.classList.add("is-hidden"));
for (const button of elements.detailTabButtons) {
  button.addEventListener("click", () => setDetailTab(button.dataset.detailTab));
}
elements.autoRecordToggle.addEventListener("change", async () => {
  try {
    updateState(await api.setAutoRecordEnabled(elements.autoRecordToggle.checked));
    log(elements.autoRecordToggle.checked ? "已啟用自動錄製。" : "已停用自動錄製。");
  } catch (error) {
    log(error.message, true);
  }
});

elements.startListenerButton.addEventListener("click", async () => {
  try {
    const port = Number(elements.portInput.value || 5300);
    updateState(await api.startListener({ port }));
    log(`正在接收 UDP ${port}。`);
  } catch (error) {
    log(error.message, true);
  }
});

elements.stopListenerButton.addEventListener("click", async () => {
  try {
    updateState(await api.stopListener());
    log("已停止接收。");
  } catch (error) {
    log(error.message, true);
  }
});

elements.openFolderButton.addEventListener("click", () => {
  const sessionId = state.loadedSessionId ?? state.currentSessionId;
  if (sessionId) {
    api.openSessionFolder(sessionId);
  }
});

elements.saveSessionNameButton.addEventListener("click", saveLoadedSessionName);
elements.saveSessionReviewButton.addEventListener("click", saveSessionReview);
elements.archiveSessionButton.addEventListener("click", toggleLoadedSessionArchive);
elements.optimizeSessionButton.addEventListener("click", optimizeLoadedSession);
elements.deleteSessionButton.addEventListener("click", deleteLoadedSession);
elements.linkSessionProfileButton.addEventListener("click", linkLoadedSessionProfile);
elements.sessionProfileSelect.addEventListener("change", updateSessionProfileLinkState);
elements.telemetryProfileSelect.addEventListener("change", renderTelemetryLinkControls);
elements.attachTelemetryProfileButton.addEventListener("click", attachTelemetryProfile);
elements.detachTelemetryProfileButton.addEventListener("click", detachTelemetryProfile);

desktopApi?.onVehicleProfilesChange?.(() => refreshVehicleProfiles());
desktopApi?.onVehicleContextChange?.((context) => {
  state.vehicleContext = context;
  if (Object.hasOwn(context ?? {}, "telemetryProfileLink")) {
    state.telemetryProfileLink = context.telemetryProfileLink;
  }
  renderTelemetryLinkControls();
});

elements.replaySlider.addEventListener("input", () => {
  stopReplayPlayback();
  renderReplayFrame(Number(elements.replaySlider.value));
});

elements.playReplayButton.addEventListener("click", toggleReplayPlayback);
elements.previousEventButton.addEventListener("click", () => jumpToAdjacentEvent(-1));
elements.nextEventButton.addEventListener("click", () => jumpToAdjacentEvent(1));

elements.lapSelect.addEventListener("change", () => {
  stopReplayPlayback();
  state.selectedLap = elements.lapSelect.value;
  resetMapView({ render: false });
  updateTimelineRange();
  renderReplayFrame(Number(elements.replaySlider.min));
});

elements.mapFocusSelect.addEventListener("change", () => {
  selectMapFocus(elements.mapFocusSelect.value);
});
elements.resetMapViewButton.addEventListener("click", () => resetMapView());
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && state.mapView.mode !== "full") {
    resetMapView();
  }
});

for (const button of elements.mapMetricButtons) {
  button.addEventListener("click", () => {
    setMapMetric(button.dataset.mapMetric);
  });
}

elements.elevationCanvas.addEventListener("pointerdown", handleElevationPointer);
elements.trackCanvas.addEventListener("pointerdown", handleTrackPointer);

api.onSample((sample) => {
  if (!state.viewActive) return;
  const frame = sampleToFrame(sample);
  state.latestLiveFrame = frame;
  rememberLiveFrame(frame);

  if (state.mode === "live") {
    renderFrame(frame, "即時");
    drawCurrentMap();
  }

  if (state.recording) {
    elements.sampleCountValue.textContent = String(Number(elements.sampleCountValue.textContent || "0") + 1);
  }
});

api.onStatus(updateState);
api.onSession(handleSessionEvent);
api.onError((message) => log(message, true));
viewRuntime.onRouteChange((route) => {
  if (!route) return;
  state.viewActive = route !== "tuning";
  if (route === "telemetry-live") setMode("live");
  if (route === "telemetry-review") setMode("review");
});
viewRuntime.onActiveChange((active) => {
  state.viewActive = active;
  if (active) scheduleCanvasRender();
  else stopReplayPlayback();
});
viewRuntime.onThemeChange(applyDesktopTheme);
viewRuntime.onUiSettingsChange(applyUiSettings);

api.getState().then(updateState).catch((error) => log(error.message, true));

setInterval(async () => {
  if (!state.viewActive) return;
  try {
    updateState(await api.getState());
  } catch (error) {
    log(error.message, true);
  }
}, 1000);

window.addEventListener("resize", () => {
  scheduleCanvasRender();
});

if (typeof ResizeObserver === "function") {
  const eventRailObserver = new ResizeObserver(() => {
    viewRuntime.scheduleRender("telemetry-event-rail", renderEventMarkers);
  });
  eventRailObserver.observe(elements.eventMarkers);
}

function initializeWidgetEditor() {
  for (const widget of widgetElements) {
    registerWidgetFields(widget);
    const controls = document.createElement("aside");
    controls.className = "widget-edit-controls";
    controls.innerHTML = `
      <button type="button" class="widget-drag-handle" data-widget-action="drag" title="拖曳排序" aria-label="拖曳排序">移動</button>
      <button type="button" data-widget-action="size" title="循環切換模組寬度">寬度</button>
      <button type="button" data-widget-action="fields" title="選擇顯示欄位">欄位</button>
      <button type="button" data-widget-action="hide" title="隱藏模組">隱藏</button>
    `;
    controls.addEventListener("click", handleWidgetAction);
    widget.prepend(controls);
    for (const edge of ["n", "ne", "e", "se", "s", "sw", "w", "nw"]) {
      const handle = document.createElement("span");
      handle.className = `widget-resize-handle is-${edge}`;
      handle.dataset.resizeEdge = edge;
      handle.setAttribute("aria-hidden", "true");
      handle.addEventListener("pointerdown", handleWidgetResizeStart);
      widget.append(handle);
    }
    widget.addEventListener("dragstart", handleWidgetDragStart);
    widget.addEventListener("dragend", handleWidgetDragEnd);
  }

  for (const zone of document.querySelectorAll("[data-widget-zone]")) {
    zone.addEventListener("dragover", handleWidgetDragOver);
    zone.addEventListener("drop", handleWidgetDrop);
  }

  elements.editLayoutButton?.addEventListener("click", () => {
    setLayoutEditing(!state.layoutEditing);
  });
  elements.resetCurrentLayoutButton?.addEventListener("click", resetCurrentWidgetLayout);
  elements.hiddenWidgetTray?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-restore-widget]");
    if (!button) return;
    setWidgetHidden(button.dataset.restoreWidget, false);
  });
  elements.showAllWidgetFieldsButton?.addEventListener("click", () => setAllWidgetFieldsVisible(true));
  elements.hideAllWidgetFieldsButton?.addEventListener("click", () => setAllWidgetFieldsVisible(false));
  elements.resetWidgetFieldsButton?.addEventListener("click", () => setAllWidgetFieldsVisible(true));
  elements.autoWidgetHeightButton?.addEventListener("click", resetActiveWidgetHeight);
  elements.widgetFieldDialog?.addEventListener("close", () => {
    state.fieldDialogWidgetId = null;
  });

  setLayoutEditing(false);
}

function applyUiSettings(settings) {
  if (!settings || typeof settings !== "object") return;
  state.uiSettings = {
    ...state.uiSettings,
    ...settings,
    widgetLayouts: {
      ...state.uiSettings.widgetLayouts,
      ...(settings.widgetLayouts ?? {})
    }
  };
  document.body.dataset.density = state.uiSettings.density ?? "compact";
  document.body.dataset.helpMode = state.uiSettings.helpMode ?? "hover";
  applyWidgetLayout();
  scheduleCanvasRender();
}

function setLayoutEditing(editing) {
  state.layoutEditing = Boolean(editing);
  document.body.classList.toggle("is-layout-editing", state.layoutEditing);
  if (elements.editLayoutButton) {
    elements.editLayoutButton.textContent = state.layoutEditing ? "完成配置" : "編輯版面";
    elements.editLayoutButton.classList.toggle("is-active", state.layoutEditing);
  }
  for (const widget of widgetElements) {
    widget.draggable = state.layoutEditing && widget.parentElement?.hasAttribute("data-widget-zone");
  }
  if (!state.layoutEditing && elements.widgetFieldDialog?.open) {
    elements.widgetFieldDialog.close();
  }
  renderWidgetToolbar();
}

function applyWidgetLayout() {
  for (const mode of Object.keys(WIDGET_DEFAULTS)) {
    const layout = widgetLayoutFor(mode);
    const order = completeWidgetOrder(mode, layout.order);
    for (const zone of document.querySelectorAll("[data-widget-zone]")) {
      const widgets = Array.from(zone.children).filter(
        (child) => child.hasAttribute("data-widget-id") && widgetMode(child.dataset.widgetId) === mode
      );
      if (widgets.length < 2) continue;
      widgets
        .sort((left, right) => order.indexOf(left.dataset.widgetId) - order.indexOf(right.dataset.widgetId))
        .forEach((widget) => zone.append(widget));
    }

    for (const widget of widgetsForMode(mode)) {
      const widgetId = widget.dataset.widgetId;
      const dimension = widgetDimensionFor(mode, widgetId, layout);
      const size = sizeForColumns(mode, widgetId, dimension.columns);
      widget.classList.toggle("is-widget-hidden", layout.hidden.includes(widgetId));
      applyWidgetDimension(widget, dimension);
      applyWidgetFieldVisibility(widget, layout.fields?.[widgetId] ?? []);
      for (const candidate of WIDGET_SIZES) {
        widget.classList.toggle(`widget-size-${candidate}`, candidate === size);
      }
      const sizeButton = widget.querySelector('[data-widget-action="size"]');
      if (sizeButton) {
        sizeButton.textContent = `寬 ${dimension.columns}/12`;
        sizeButton.title = `目前寬度 ${dimension.columns}/12；可拖曳四周控制點或按下循環切換`;
      }
    }
  }
  renderWidgetToolbar();
}

function renderWidgetToolbar() {
  const modeLabel = state.mode === "review" ? "賽事庫" : "即時遙測";
  if (elements.widgetWorkspaceLabel) {
    elements.widgetWorkspaceLabel.textContent = `${modeLabel}工作區`;
  }
  if (elements.widgetLayoutStatus) {
    elements.widgetLayoutStatus.textContent = state.layoutEditing
      ? "拖曳標題排序；拖曳四邊或四角調整寬高；「欄位」可控制內容"
      : "固定車輛身分與掛鉤狀態；其餘模組可自行配置";
  }
  if (!elements.hiddenWidgetTray) return;

  const layout = widgetLayoutFor(state.mode);
  elements.hiddenWidgetTray.replaceChildren();
  for (const widgetId of layout.hidden) {
    const widget = document.querySelector(`[data-widget-id="${widgetId}"]`);
    if (!widget || widgetMode(widgetId) !== state.mode) continue;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "restore-widget-button";
    button.dataset.restoreWidget = widgetId;
    button.textContent = `顯示 ${widget.dataset.widgetLabel ?? widgetId}`;
    elements.hiddenWidgetTray.append(button);
  }
}

function handleWidgetAction(event) {
  const button = event.target.closest("[data-widget-action]");
  if (!button || !state.layoutEditing) return;
  const widget = button.closest("[data-widget-id]");
  if (!widget) return;
  event.stopPropagation();

  if (button.dataset.widgetAction === "hide") {
    setWidgetHidden(widget.dataset.widgetId, true);
  } else if (button.dataset.widgetAction === "size") {
    cycleWidgetSize(widget.dataset.widgetId);
  } else if (button.dataset.widgetAction === "fields") {
    openWidgetFieldDialog(widget.dataset.widgetId);
  }
}

function handleWidgetDragStart(event) {
  const widget = event.currentTarget;
  if (!state.layoutEditing || !widget.draggable || state.resizingWidget) {
    event.preventDefault();
    return;
  }
  state.draggedWidgetId = widget.dataset.widgetId;
  widget.classList.add("is-widget-dragging");
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", state.draggedWidgetId);
  }
}

function handleWidgetDragOver(event) {
  if (!state.layoutEditing || !state.draggedWidgetId) return;
  const zone = event.currentTarget;
  const draggedWidget = document.querySelector(`[data-widget-id="${state.draggedWidgetId}"]`);
  if (!draggedWidget || draggedWidget.parentElement !== zone) return;
  event.preventDefault();
  if (event.dataTransfer) event.dataTransfer.dropEffect = "move";

  const candidate = event.target.closest("[data-widget-id]");
  if (!candidate || candidate === draggedWidget || candidate.parentElement !== zone) {
    zone.append(draggedWidget);
    return;
  }
  const bounds = candidate.getBoundingClientRect();
  const before = Math.abs(event.clientY - (bounds.top + bounds.height / 2)) >
    Math.abs(event.clientX - (bounds.left + bounds.width / 2))
    ? event.clientY < bounds.top + bounds.height / 2
    : event.clientX < bounds.left + bounds.width / 2;
  zone.insertBefore(draggedWidget, before ? candidate : candidate.nextSibling);
}

function handleWidgetDrop(event) {
  if (!state.draggedWidgetId) return;
  event.preventDefault();
  persistCurrentWidgetLayout();
}

function handleWidgetDragEnd(event) {
  event.currentTarget.classList.remove("is-widget-dragging");
  if (state.draggedWidgetId) {
    state.draggedWidgetId = null;
    persistCurrentWidgetLayout();
  }
}

function cycleWidgetSize(widgetId) {
  const mode = widgetMode(widgetId);
  if (!mode) return;
  const layout = widgetLayoutFor(mode);
  const defaults = WIDGET_DEFAULTS[mode].dimensions[widgetId];
  const currentDimension = widgetDimensionFor(mode, widgetId, layout);
  const presets = [...new Set([defaults.minColumns, defaults.columns, 12])].sort((left, right) => left - right);
  const currentIndex = presets.indexOf(currentDimension.columns);
  const nextColumns = presets[(currentIndex + 1) % presets.length];
  const nextSize = sizeForColumns(mode, widgetId, nextColumns);
  state.uiSettings.widgetLayouts[mode] = {
    ...layout,
    sizes: { ...layout.sizes, [widgetId]: nextSize },
    dimensions: {
      ...layout.dimensions,
      [widgetId]: { ...layout.dimensions?.[widgetId], columns: nextColumns }
    }
  };
  applyWidgetLayout();
  persistUiSettings();
}

function setWidgetHidden(widgetId, hidden) {
  const mode = widgetMode(widgetId);
  if (!mode) return;
  const layout = widgetLayoutFor(mode);
  const hiddenWidgets = new Set(layout.hidden);
  if (hidden) hiddenWidgets.add(widgetId);
  else hiddenWidgets.delete(widgetId);
  state.uiSettings.widgetLayouts[mode] = { ...layout, hidden: Array.from(hiddenWidgets) };
  applyWidgetLayout();
  persistUiSettings();
}

function resetCurrentWidgetLayout() {
  state.uiSettings.widgetLayouts[state.mode] = {
    order: [],
    hidden: [],
    sizes: {},
    dimensions: {},
    fields: {}
  };
  applyWidgetLayout();
  persistUiSettings();
}

function persistCurrentWidgetLayout() {
  const mode = state.mode;
  const layout = widgetLayoutFor(mode);
  state.uiSettings.widgetLayouts[mode] = {
    ...layout,
    order: completeWidgetOrder(mode, widgetsForMode(mode).map((widget) => widget.dataset.widgetId))
  };
  persistUiSettings();
}

async function persistUiSettings() {
  try {
    const saved = await desktopApi?.setUiSettings?.(state.uiSettings);
    if (saved) applyUiSettings(saved);
  } catch (error) {
    log(`無法保存介面配置：${error.message}`, true);
  }
}

function widgetLayoutFor(mode) {
  const layout = state.uiSettings.widgetLayouts?.[mode] ?? {};
  return {
    order: Array.isArray(layout.order) ? layout.order : [],
    hidden: Array.isArray(layout.hidden) ? layout.hidden : [],
    sizes: layout.sizes && typeof layout.sizes === "object" ? layout.sizes : {},
    dimensions: layout.dimensions && typeof layout.dimensions === "object" ? layout.dimensions : {},
    fields: layout.fields && typeof layout.fields === "object" ? layout.fields : {}
  };
}

function widgetsForMode(mode) {
  return widgetElements.filter((widget) => widgetMode(widget.dataset.widgetId) === mode);
}

function widgetMode(widgetId) {
  if (widgetId?.startsWith("live-")) return "live";
  if (widgetId?.startsWith("review-")) return "review";
  return null;
}

function completeWidgetOrder(mode, order) {
  const validIds = new Set(WIDGET_DEFAULTS[mode].order);
  const normalized = Array.from(new Set(order)).filter((widgetId) => validIds.has(widgetId));
  for (const widgetId of WIDGET_DEFAULTS[mode].order) {
    if (!normalized.includes(widgetId)) normalized.push(widgetId);
  }
  return normalized;
}

function handleWidgetResizeStart(event) {
  if (!state.layoutEditing || event.button !== 0) return;
  const handle = event.currentTarget;
  const widget = handle.closest("[data-widget-id]");
  const mode = widgetMode(widget?.dataset.widgetId);
  if (!widget || !mode) return;
  event.preventDefault();
  event.stopPropagation();

  const layout = widgetLayoutFor(mode);
  const dimension = widgetDimensionFor(mode, widget.dataset.widgetId, layout);
  const bounds = widget.getBoundingClientRect();
  const zoneBounds = widget.parentElement.getBoundingClientRect();
  const defaults = WIDGET_DEFAULTS[mode].dimensions[widget.dataset.widgetId];
  state.resizingWidget = {
    widgetId: widget.dataset.widgetId,
    mode,
    edge: handle.dataset.resizeEdge,
    startX: event.clientX,
    startY: event.clientY,
    startColumns: dimension.columns,
    startHeight: bounds.height,
    columns: dimension.columns,
    height: dimension.height,
    columnUnit: Math.max(1, zoneBounds.width / 12),
    minColumns: defaults.minColumns,
    minHeight: defaults.minHeight
  };
  document.body.classList.add("is-widget-resizing");
  window.addEventListener("pointermove", handleWidgetResizeMove);
  window.addEventListener("pointerup", handleWidgetResizeEnd, { once: true });
}

function handleWidgetResizeMove(event) {
  const resize = state.resizingWidget;
  if (!resize) return;
  const widget = document.querySelector(`[data-widget-id="${resize.widgetId}"]`);
  if (!widget) return;

  if (resize.edge.includes("e") || resize.edge.includes("w")) {
    const horizontalDelta = resize.edge.includes("w")
      ? resize.startX - event.clientX
      : event.clientX - resize.startX;
    resize.columns = clampNumber(
      Math.round(resize.startColumns + horizontalDelta / resize.columnUnit),
      resize.minColumns,
      12
    );
  }
  if (resize.edge.includes("n") || resize.edge.includes("s")) {
    const verticalDelta = resize.edge.includes("n")
      ? resize.startY - event.clientY
      : event.clientY - resize.startY;
    resize.height = clampNumber(Math.round(resize.startHeight + verticalDelta), resize.minHeight, 3200);
  }
  applyWidgetDimension(widget, { columns: resize.columns, height: resize.height });
  const sizeButton = widget.querySelector('[data-widget-action="size"]');
  if (sizeButton) sizeButton.textContent = `寬 ${resize.columns}/12`;
  scheduleCanvasRender();
}

function handleWidgetResizeEnd() {
  const resize = state.resizingWidget;
  window.removeEventListener("pointermove", handleWidgetResizeMove);
  document.body.classList.remove("is-widget-resizing");
  state.resizingWidget = null;
  if (!resize) return;

  const layout = widgetLayoutFor(resize.mode);
  const previous = layout.dimensions?.[resize.widgetId] ?? {};
  const resizedHorizontally = resize.edge.includes("e") || resize.edge.includes("w");
  const resizedVertically = resize.edge.includes("n") || resize.edge.includes("s");
  state.uiSettings.widgetLayouts[resize.mode] = {
    ...layout,
    sizes: {
      ...layout.sizes,
      [resize.widgetId]: sizeForColumns(resize.mode, resize.widgetId, resize.columns)
    },
    dimensions: {
      ...layout.dimensions,
      [resize.widgetId]: {
        ...previous,
        columns: resizedHorizontally ? resize.columns : widgetDimensionFor(resize.mode, resize.widgetId, layout).columns,
        height: resizedVertically ? resize.height : previous.height ?? null
      }
    }
  };
  applyWidgetLayout();
  persistUiSettings();
}

function widgetDimensionFor(mode, widgetId, layout) {
  const defaults = WIDGET_DEFAULTS[mode].dimensions[widgetId];
  const saved = layout.dimensions?.[widgetId] ?? {};
  let columns = saved.columns == null ? NaN : Number(saved.columns);
  if (!Number.isFinite(columns)) {
    const legacySize = layout.sizes?.[widgetId] ?? WIDGET_DEFAULTS[mode].sizes[widgetId];
    columns = legacySize === "wide" ? 12 : legacySize === "compact" ? defaults.minColumns : defaults.columns;
  }
  const height = saved.height == null ? NaN : Number(saved.height);
  return {
    columns: clampNumber(Math.round(columns), defaults.minColumns, 12),
    height: Number.isFinite(height) ? clampNumber(Math.round(height), defaults.minHeight, 3200) : null
  };
}

function applyWidgetDimension(widget, dimension) {
  widget.style.setProperty("--widget-column-span", String(dimension.columns));
  widget.dataset.widgetColumns = String(dimension.columns);
  if (Number.isFinite(dimension.height)) {
    widget.style.setProperty("--widget-user-height", `${dimension.height}px`);
    widget.classList.add("has-custom-height");
  } else {
    widget.style.removeProperty("--widget-user-height");
    widget.classList.remove("has-custom-height");
  }
}

function sizeForColumns(mode, widgetId, columns) {
  const defaults = WIDGET_DEFAULTS[mode].dimensions[widgetId];
  if (columns >= 12) return "wide";
  if (columns <= defaults.minColumns) return "compact";
  return "standard";
}

function registerWidgetFields(widget) {
  const widgetId = widget.dataset.widgetId;
  const definitions = [];
  const add = (key, label, targets) => {
    const normalizedKey = normalizeFieldKey(key);
    const targetList = Array.from(targets ?? []).filter(Boolean);
    if (!normalizedKey || !targetList.length) return;
    for (const target of targetList) {
      target.dataset.widgetFieldKey = normalizedKey;
      target.dataset.widgetFieldLabel = cleanFieldLabel(label);
    }
    definitions.push({ key: normalizedKey, label: cleanFieldLabel(label) });
  };

  if (widgetId === "live-core") {
    for (const [index, item] of Array.from(widget.querySelectorAll(":scope > div")).entries()) {
      add(fieldKeyFromElement(item, `core-${index}`), item.querySelector(":scope > span")?.textContent, [item]);
    }
  } else if (widgetId === "live-data") {
    for (const [index, card] of Array.from(widget.querySelectorAll(".live-visual-card")).entries()) {
      add(`visual-${index}`, card.querySelector("h3")?.textContent, [card]);
    }
    for (const [index, item] of Array.from(widget.querySelectorAll(".snapshot-grid > div")).entries()) {
      const panel = item.closest(".snapshot-panel");
      const label = `${panel?.querySelector("h3")?.textContent ?? "資料"} · ${item.querySelector("dt")?.textContent ?? ""}`;
      add(fieldKeyFromElement(item, `data-${index}`), label, [item]);
    }
  } else if (widgetId === "live-wheels") {
    for (const [fieldKey, label] of WHEEL_FIELDS) {
      const targets = widget.querySelectorAll(`.wheel-card dl > div:has(dd[data-field="${fieldKey}"])`);
      add(`wheel-${fieldKey}`, label, targets);
    }
  } else if (widgetId === "review-sessions") {
    add("session-filters", "搜尋與篩選", [widget.querySelector(".session-tools")]);
    add("storage-summary", "儲存空間摘要", [widget.querySelector(".storage-summary")]);
    add("session-list", "賽事紀錄清單", [widget.querySelector(".session-list")]);
  } else if (widgetId === "review-details") {
    add("session-name", "賽事名稱", [widget.querySelector(".rename-row")]);
    add("session-folder", "檔案位置", [widget.querySelector(".file-list")]);
    for (const [index, item] of Array.from(widget.querySelectorAll(".session-context-grid > div")).entries()) {
      add(fieldKeyFromElement(item, `context-${index}`), item.querySelector("span")?.textContent, [item]);
    }
    add("tuning-context", "錄製時調校資料", [widget.querySelector(".tuning-context")]);
    add("review-notes", "試車紀錄與修改方向", [widget.querySelector(".session-review-editor")]);
  } else if (widgetId === "review-analysis") {
    add("replay-controls", "回放控制", [widget.querySelector(".replay-controls")]);
    for (const [index, item] of Array.from(widget.querySelectorAll(".track-analysis-item")).entries()) {
      add(fieldKeyFromElement(item, `track-${index}`), item.querySelector("span")?.textContent, [item]);
    }
    add("track-map", "單圈地圖", [widget.querySelector(".review-map-panel")]);
    add("elevation", "高度資料", [widget.querySelector(".elevation-strip")]);
    add("timeline", "播放時間軸", [widget.querySelector(".timeline")]);
    add("event-rail", "判讀事件時間軸", [widget.querySelector(".event-rail")]);
    add("findings", "判讀證據與調校建議", [widget.querySelector(".findings")]);
  }
  widget._fieldDefinitions = Array.from(new Map(definitions.map((definition) => [definition.key, definition])).values());
}

function fieldKeyFromElement(element, fallback) {
  const identified = element?.id || element?.querySelector("[id]")?.id;
  return normalizeFieldKey(identified || fallback);
}

function normalizeFieldKey(value) {
  return String(value ?? "")
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .toLowerCase()
    .replace(/[^a-z0-9:.-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 96);
}

function cleanFieldLabel(value) {
  return String(value ?? "未命名欄位").replace(/\s+/g, " ").trim().slice(0, 80) || "未命名欄位";
}

function applyWidgetFieldVisibility(widget, hiddenFieldKeys) {
  const hidden = new Set(Array.isArray(hiddenFieldKeys) ? hiddenFieldKeys : []);
  for (const field of widget.querySelectorAll("[data-widget-field-key]")) {
    field.classList.toggle("is-widget-field-hidden", hidden.has(field.dataset.widgetFieldKey));
  }
}

function openWidgetFieldDialog(widgetId) {
  const widget = document.querySelector(`[data-widget-id="${widgetId}"]`);
  if (!widget || !elements.widgetFieldDialog) return;
  state.fieldDialogWidgetId = widgetId;
  elements.widgetFieldDialogTitle.textContent = `${widget.dataset.widgetLabel ?? "模組"}顯示欄位`;
  renderWidgetFieldList();
  elements.widgetFieldDialog.showModal();
}

function renderWidgetFieldList() {
  const widgetId = state.fieldDialogWidgetId;
  const widget = document.querySelector(`[data-widget-id="${widgetId}"]`);
  if (!widget || !elements.widgetFieldList) return;
  const mode = widgetMode(widgetId);
  const hidden = new Set(widgetLayoutFor(mode).fields?.[widgetId] ?? []);
  elements.widgetFieldList.replaceChildren();
  for (const definition of widget._fieldDefinitions ?? []) {
    const label = document.createElement("label");
    const input = document.createElement("input");
    const text = document.createElement("span");
    input.type = "checkbox";
    input.checked = !hidden.has(definition.key);
    input.addEventListener("change", () => {
      setWidgetFieldVisible(widgetId, definition.key, input.checked);
    });
    text.textContent = definition.label;
    label.append(input, text);
    elements.widgetFieldList.append(label);
  }
}

function setWidgetFieldVisible(widgetId, fieldKey, visible) {
  const mode = widgetMode(widgetId);
  if (!mode) return;
  const layout = widgetLayoutFor(mode);
  const hidden = new Set(layout.fields?.[widgetId] ?? []);
  if (visible) hidden.delete(fieldKey);
  else hidden.add(fieldKey);
  state.uiSettings.widgetLayouts[mode] = {
    ...layout,
    fields: { ...layout.fields, [widgetId]: Array.from(hidden) }
  };
  applyWidgetLayout();
  persistUiSettings();
}

function setAllWidgetFieldsVisible(visible) {
  const widgetId = state.fieldDialogWidgetId;
  const widget = document.querySelector(`[data-widget-id="${widgetId}"]`);
  const mode = widgetMode(widgetId);
  if (!widget || !mode) return;
  const layout = widgetLayoutFor(mode);
  const hidden = visible ? [] : (widget._fieldDefinitions ?? []).map((definition) => definition.key);
  state.uiSettings.widgetLayouts[mode] = {
    ...layout,
    fields: { ...layout.fields, [widgetId]: hidden }
  };
  applyWidgetLayout();
  renderWidgetFieldList();
  persistUiSettings();
}

function resetActiveWidgetHeight() {
  const widgetId = state.fieldDialogWidgetId;
  const mode = widgetMode(widgetId);
  if (!mode) return;
  const layout = widgetLayoutFor(mode);
  state.uiSettings.widgetLayouts[mode] = {
    ...layout,
    dimensions: {
      ...layout.dimensions,
      [widgetId]: { ...layout.dimensions?.[widgetId], height: null }
    }
  };
  applyWidgetLayout();
  persistUiSettings();
}

function clampNumber(value, minimum, maximum) {
  return Math.max(minimum, Math.min(maximum, value));
}

function sizeLabel(size) {
  return { compact: "精簡", standard: "標準", wide: "展開" }[size] ?? "標準";
}

function applyDesktopTheme(theme) {
  const normalizedTheme = theme === "dark" ? "dark" : "light";
  document.body.dataset.theme = normalizedTheme;
  scheduleCanvasRender();
}

function scheduleCanvasRender() {
  viewRuntime.scheduleRender("telemetry-canvases", () => {
    drawCurrentMap();
    drawCurrentElevation();
    renderEventMarkers();
    drawLiveVisuals(state.latestLiveFrame ?? emptyFrame(), false);
  });
}

function setMode(mode) {
  state.mode = mode;
  const isLive = mode === "live";
  document.body.classList.toggle("is-review-mode", !isLive);
  elements.liveMode.classList.toggle("is-active", isLive);
  elements.reviewMode.classList.toggle("is-active", !isLive);
  elements.dataPanelTitle.textContent = isLive ? "即時車輛監控" : "賽事紀錄回放";
  elements.sourceModeLabel.textContent = isLive ? "即時" : "回放";
  elements.mapTitle.textContent = isLive ? "即時路線" : "單圈地圖";
  updateMapFocusControls();

  if (isLive) {
    renderFrame(state.latestLiveFrame ?? emptyFrame(), state.latestLiveFrame ? "即時" : "尚無即時樣本");
  } else if (state.replay?.frames?.length) {
    renderReplayFrame(state.selectedFrameIndex);
  } else {
    renderReplayEmpty();
  }
  applyWidgetLayout();
  drawCurrentMap();
  drawCurrentElevation();
}

function setMapMetric(metric) {
  if (!MAP_METRICS.has(metric)) {
    return;
  }

  state.mapMetric = metric;
  for (const button of elements.mapMetricButtons) {
    button.classList.toggle("is-active", button.dataset.mapMetric === metric);
  }
  drawCurrentMap();
}

function setDetailTab(tabName) {
  for (const button of elements.detailTabButtons) {
    const active = button.dataset.detailTab === tabName;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-selected", String(active));
  }
  for (const panel of elements.detailPanels) {
    panel.classList.toggle("is-compact-active", panel.dataset.detailPanel === tabName);
  }
}

function updateState(nextState) {
  if (!nextState) {
    return;
  }

  const listener = nextState.listener ?? nextState;
  const autoRecord = nextState.autoRecord ?? {};
  state.recording = Boolean(nextState.recording);
  state.listening = Boolean(listener.listening);
  renderTelemetryLinkControls();
  elements.autoRecordToggle.checked = autoRecord.enabled !== false;
  elements.packetsValue.textContent = String(listener.packetsReceived ?? 0);
  elements.decodedValue.textContent = String(listener.packetsDecoded ?? 0);
  elements.errorsValue.textContent = String(listener.decodeErrors ?? 0);
  elements.lastPacketValue.textContent = formatClock(listener.lastPacketAt);

  if (nextState.session) {
    updateSession(nextState.session);
  }

  if (nextState.lastSample) {
    const frame = sampleToFrame(nextState.lastSample);
    state.latestLiveFrame = frame;
    if (state.mode === "live") {
      renderFrame(frame, "即時");
      drawCurrentMap();
    }
  }
}

function updateSession(session) {
  if (!session) {
    elements.reviewNameInput.disabled = true;
    elements.saveSessionNameButton.disabled = true;
    setSessionEditorEnabled(false);
    return;
  }

  state.currentSessionId = session.id ?? state.currentSessionId;
  if (session.id === state.loadedSessionId || session.endedAt) state.loadedSession = session;
  state.currentSessionDirectory = session.directory;
  const displayName = session.metadata?.name || session.metadata?.defaultName || session.id || "";
  elements.sampleCountValue.textContent = String(session.sampleCount ?? 0);
  elements.folderValue.textContent = session.directory ?? "-";
  elements.openFolderButton.disabled = !session.directory;
  elements.reviewNameInput.value = displayName;
  elements.reviewNameInput.disabled = !session.id;
  elements.saveSessionNameButton.disabled = !session.id;
  setSessionEditorEnabled(Boolean(session.id));
  elements.archiveSessionButton.disabled = !session.endedAt;
  elements.deleteSessionButton.disabled = !session.endedAt;
  elements.loadedSessionMeta.textContent = session.id
    ? `${displayName}，${session.sampleCount ?? 0} 筆樣本`
    : "尚未載入賽事。";
  renderSessionContext(session);
}

function setSessionEditorEnabled(enabled) {
  for (const element of [
    elements.archiveSessionButton,
    elements.optimizeSessionButton,
    elements.deleteSessionButton,
    elements.trackNameInput,
    elements.testPurposeInput,
    elements.sessionNotesInput,
    elements.modificationDirectionInput,
    elements.saveSessionReviewButton
  ]) {
    element.disabled = !enabled;
  }
}

function renderSessionContext(session) {
  const metadata = session.metadata ?? {};
  const vehicleContext = metadata.vehicleContext ?? null;
  const tuningContext = metadata.tuningContext ?? null;
  const snapshot = tuningContext?.snapshot ?? {};
  const vehicle = snapshot.vehicle ?? {};
  const appliedRevision = snapshot.appliedTuneRevision ?? null;
  const recommended = snapshot.recommendedTune ?? null;
  const quality = session.summary?.quality ?? metadata.quality ?? null;
  const catalogEntry = state.sessions.find((item) => item.id === session.id);
  const review = metadata.review ?? {};

  elements.contextVehicleValue.textContent = vehicle.vehicleName || vehicleContext?.linkedProfile?.name || "未連結配置";
  elements.contextObservedVehicleValue.textContent = vehicleContext?.observedLabel || formatObservedVehicle(vehicleContext?.observedVehicle);
  elements.contextVehicleMatchValue.textContent = formatVehicleMatchStatus(vehicleContext);
  elements.contextTuneRevisionValue.textContent = appliedRevision?.revisionId
    ? shortRevisionId(appliedRevision.revisionId)
    : recommended ? "只有建議快照" : "未連結";
  elements.contextQualityValue.textContent = formatQualityLabel(quality);
  elements.contextSizeValue.textContent = formatBytes(catalogEntry?.sizeBytes ?? 0);
  elements.archiveSessionButton.textContent = metadata.archived ? "取消封存" : "封存";
  elements.optimizeSessionButton.disabled = !session.endedAt || Boolean(metadata.storageOptimizedAt);
  elements.optimizeSessionButton.textContent = metadata.storageOptimizedAt ? "已壓縮" : "壓縮舊紀錄";
  elements.trackNameInput.value = review.trackName ?? "";
  elements.testPurposeInput.value = review.testPurpose ?? "";
  elements.sessionNotesInput.value = review.notes ?? "";
  elements.modificationDirectionInput.value = review.modificationDirection ?? "";
  renderTuningContext(tuningContext);
  renderSessionProfileOptions(
    vehicleContext?.linkedProfile?.id ?? "",
    vehicleContext?.linkedRevision?.revisionId ?? tuningContext?.linkedRevisionId ?? appliedRevision?.revisionId ?? ""
  );
}

function renderTuningContext(context) {
  elements.tuningContextValues.replaceChildren();
  const snapshot = context?.snapshot ?? null;
  if (!snapshot) {
    elements.tuningContextStatus.textContent = "無調校快照";
    return;
  }

  const applied = snapshot.appliedTuneRevision ?? null;
  const recommendation = snapshot.recommendedTune ?? null;
  const gameValues = applied?.gameValues ?? recommendation?.gameValues ?? null;
  const values = gameValues ?? applied?.values ?? recommendation?.values ?? null;
  const linkedAfterRace = context?.linkOrigin === "post-race" || context?.appliedAtCapture === false;
  const linkedBeforeRace = context?.linkOrigin === "manual-pre-race";
  elements.tuningContextStatus.textContent = linkedAfterRace
    ? applied
      ? `賽後連結 · ${shortRevisionId(applied.revisionId)}（未證明當時套用）`
      : "賽後連結配置（未證明比賽當時套用）"
    : linkedBeforeRace
      ? applied
        ? `賽前掛鉤 · ${shortRevisionId(applied.revisionId)}`
        : "賽前手動掛鉤配置"
    : applied
      ? `已確認套用 · ${shortRevisionId(applied.revisionId)}`
      : recommendation ? "建議值快照 · 未確認實際套用" : "只有配置快照";
  if (!values) return;

  for (const [key, label, unit, legacyScale = 1] of TUNE_DISPLAY_FIELDS) {
    if (!Number.isFinite(Number(values[key]))) continue;
    const item = document.createElement("div");
    const name = document.createElement("span");
    const value = document.createElement("strong");
    name.textContent = label;
    const scale = gameValues ? 1 : legacyScale;
    value.textContent = `${formatNumber(Number(values[key]) * scale, 2)}${unit ? ` ${unit}` : ""}`;
    const fieldKey = normalizeFieldKey(`tune-${key}`);
    item.dataset.widgetFieldKey = fieldKey;
    item.dataset.widgetFieldLabel = cleanFieldLabel(`調校 · ${label}`);
    item.append(name, value);
    elements.tuningContextValues.append(item);
    registerDynamicWidgetField("review-details", fieldKey, `調校 · ${label}`);
  }
  applyWidgetFieldVisibility(
    document.querySelector('[data-widget-id="review-details"]'),
    widgetLayoutFor("review").fields?.["review-details"] ?? []
  );
}

function registerDynamicWidgetField(widgetId, key, label) {
  const widget = document.querySelector(`[data-widget-id="${widgetId}"]`);
  if (!widget) return;
  const definitions = widget._fieldDefinitions ?? [];
  if (!definitions.some((definition) => definition.key === key)) {
    definitions.push({ key, label: cleanFieldLabel(label) });
    widget._fieldDefinitions = definitions;
  }
}

function revisionTargetValue(profileId, revisionId) {
  return `${profileId}::${revisionId}`;
}

function parseRevisionTarget(value) {
  const separatorIndex = String(value ?? "").indexOf("::");
  if (separatorIndex < 1) return { profileId: null, revisionId: null };
  return {
    profileId: value.slice(0, separatorIndex),
    revisionId: value.slice(separatorIndex + 2) || null,
  };
}

function sessionRevisionTarget(session) {
  const vehicleContext = session?.metadata?.vehicleContext;
  const tuningContext = session?.metadata?.tuningContext;
  return {
    profileId: vehicleContext?.linkedProfile?.id ?? "",
    revisionId: vehicleContext?.linkedRevision?.revisionId
      ?? tuningContext?.linkedRevisionId
      ?? tuningContext?.snapshot?.appliedTuneRevision?.revisionId
      ?? "",
  };
}

async function refreshVehicleProfiles() {
  if (!desktopApi?.listVehicleProfiles) return;
  try {
    const [profileState, vehicleContext, telemetryProfileLink] = await Promise.all([
      desktopApi.listVehicleProfiles(),
      desktopApi.getVehicleContext?.() ?? Promise.resolve(null),
      desktopApi.getTelemetryProfileLink?.() ?? Promise.resolve(null)
    ]);
    state.vehicleProfiles = profileState?.profiles ?? [];
    const revisionLists = await Promise.all(state.vehicleProfiles.map(async (profile) => {
      try {
        const result = await desktopApi.listProfileRevisions(profile.id);
        return (result?.revisions ?? []).map((revision) => ({ profile, revision }));
      } catch {
        return [];
      }
    }));
    state.revisionTargets = revisionLists.flat();
    state.vehicleContext = vehicleContext;
    state.telemetryProfileLink = telemetryProfileLink;
    const selectedSessionTarget = sessionRevisionTarget(state.loadedSession);
    renderSessionProfileOptions(selectedSessionTarget.profileId, selectedSessionTarget.revisionId);
    renderTelemetryLinkControls();
  } catch {
    state.vehicleProfiles = [];
    state.revisionTargets = [];
    renderSessionProfileOptions();
    renderTelemetryLinkControls();
  }
}

function renderTelemetryLinkControls() {
  const selectedBeforeRender = elements.telemetryProfileSelect.value;
  const linkedProfileId = state.telemetryProfileLink?.profileId ?? state.vehicleContext?.linkedProfile?.id ?? "";
  const linkedRevisionId = state.telemetryProfileLink?.revisionId ?? state.vehicleContext?.linkedRevision?.revisionId ?? "";
  const linkedValue = linkedProfileId && linkedRevisionId
    ? revisionTargetValue(linkedProfileId, linkedRevisionId)
    : "";
  elements.telemetryProfileSelect.replaceChildren(new Option("選擇車輛與已確認版本", ""));
  for (const { profile, revision } of state.revisionTargets) {
    elements.telemetryProfileSelect.append(new Option(
      `${profile.name} · ${revision.label} · ${formatDateTime(revision.savedAt)}`,
      revisionTargetValue(profile.id, revision.revisionId)
    ));
  }
  const nextSelection = state.revisionTargets.some(({ profile, revision }) =>
    revisionTargetValue(profile.id, revision.revisionId) === selectedBeforeRender)
    ? selectedBeforeRender
    : linkedValue;
  elements.telemetryProfileSelect.value = nextSelection;
  elements.telemetryProfileSelect.disabled = !state.revisionTargets.length || state.changingTelemetryLink;
  elements.attachTelemetryProfileButton.disabled =
    !nextSelection || nextSelection === linkedValue || state.changingTelemetryLink;
  elements.detachTelemetryProfileButton.disabled = !linkedProfileId || state.changingTelemetryLink;

  const context = state.vehicleContext ?? {};
  const profileName = context.linkedProfile?.name
    ?? state.vehicleProfiles.find((profile) => profile.id === linkedProfileId)?.name
    ?? "已遺失的配置";
  const linkedTarget = state.revisionTargets.find(({ profile, revision }) =>
    profile.id === linkedProfileId && revision.revisionId === linkedRevisionId);
  const targetLabel = linkedTarget
    ? `${profileName} · ${linkedTarget.revision.label}`
    : linkedRevisionId ? `${profileName} · 指定版本` : `${profileName} · 舊制可變配置`;
  const recordingSuffix = state.recording ? "；變更將從下一場賽事生效" : "";
  const status = context.linkStatus ?? (linkedProfileId ? "manual-unverified" : "detached");
  const labels = {
    detached: "未掛鉤；車輛辨識只作提示。",
    "manual-exact": `已掛鉤「${targetLabel}」；遊戲車輛辨識相符。`,
    "manual-build-mismatch": `已掛鉤「${targetLabel}」；同車型但目前改裝資料不同。`,
    "manual-model-mismatch": `已掛鉤「${targetLabel}」；目前遊戲車輛是其他車型。`,
    "manual-unverified": `已掛鉤「${targetLabel}」；尚無足夠辨識特徵可核對。`,
    "missing-profile": "掛鉤的配置已不存在，請重新選擇或脫鉤。",
    "missing-revision": "掛鉤的調校版本已不存在，請重新指定遙測依據。"
  };
  elements.telemetryLinkStatus.textContent = `${labels[status] ?? labels.detached}${recordingSuffix}`;
  elements.telemetryLinkStatus.classList.remove("is-match", "is-warning", "is-error");
  if (status === "manual-exact") elements.telemetryLinkStatus.classList.add("is-match");
  if (["manual-build-mismatch", "manual-unverified"].includes(status)) {
    elements.telemetryLinkStatus.classList.add("is-warning");
  }
  if (["manual-model-mismatch", "missing-profile", "missing-revision"].includes(status)) {
    elements.telemetryLinkStatus.classList.add("is-error");
  }

  const observedLabel = context.observedVehicle ? context.observedLabel : "等待 FH6";
  const revisionLabel = linkedTarget?.revision.label
    ?? (context.linkedRevision?.savedAt ? `版本 ${formatDateTime(context.linkedRevision.savedAt)}` : linkedRevisionId ? "指定版本" : "未指定");
  const contextTone = status === "manual-exact"
    ? "match"
    : ["manual-model-mismatch", "missing-profile", "missing-revision"].includes(status)
      ? "error"
      : status === "detached" ? "" : "warning";
  const monitoringLabel = !state.listening
    ? "接收器未啟動"
    : !linkedProfileId
      ? "接收中 · 未掛鉤"
      : status === "manual-exact"
        ? state.recording ? "錄製中 · 車輛一致" : "就緒 · 車輛一致"
        : state.recording ? "錄製中 · 待確認" : "接收中 · 待確認";

  elements.runObservedVehicle.textContent = observedLabel;
  elements.runObservedVehicle.title = context.observedLabel ?? "尚未收到 FH6 Data Out";
  elements.runLinkedProfile.textContent = linkedProfileId ? profileName : "未掛鉤";
  elements.runLinkedRevision.textContent = linkedProfileId ? revisionLabel : "未指定";
  elements.runMonitoringState.textContent = monitoringLabel;
  for (const element of [
    elements.runObservedVehicle,
    elements.runLinkedProfile,
    elements.runLinkedRevision,
    elements.runMonitoringState
  ]) {
    element.classList.remove("is-match", "is-warning", "is-error");
    if (contextTone) element.classList.add(`is-${contextTone}`);
  }
  if (!state.listening) {
    elements.runMonitoringState.classList.remove("is-match", "is-error");
    elements.runMonitoringState.classList.add("is-warning");
  }
}

async function attachTelemetryProfile() {
  const target = parseRevisionTarget(elements.telemetryProfileSelect.value);
  if (!target.profileId || !target.revisionId || state.changingTelemetryLink) return;
  state.changingTelemetryLink = true;
  renderTelemetryLinkControls();
  try {
    state.telemetryProfileLink = await desktopApi.setTelemetryProfileLink(target);
    state.vehicleContext = await desktopApi.getVehicleContext();
    renderTelemetryLinkControls();
    log(`已掛鉤「${state.vehicleContext?.linkedProfile?.name ?? "車輛配置"}」的指定版本；後續賽事將使用不可變快照。`);
  } catch (error) {
    log(error.message, true);
  } finally {
    state.changingTelemetryLink = false;
    renderTelemetryLinkControls();
  }
}

async function detachTelemetryProfile() {
  if (state.changingTelemetryLink) return;
  state.changingTelemetryLink = true;
  renderTelemetryLinkControls();
  try {
    state.telemetryProfileLink = await desktopApi.setTelemetryProfileLink(null);
    state.vehicleContext = await desktopApi.getVehicleContext();
    renderTelemetryLinkControls();
    log("已脫鉤；後續賽事只保存遊戲偵測資料，不帶入車輛配置。");
  } catch (error) {
    log(error.message, true);
  } finally {
    state.changingTelemetryLink = false;
    renderTelemetryLinkControls();
  }
}

function renderSessionProfileOptions(selectedProfileId = "", selectedRevisionId = "") {
  elements.sessionProfileSelect.replaceChildren();
  if (!state.revisionTargets.length) {
    elements.sessionProfileSelect.append(new Option("尚無已確認版本", ""));
    elements.sessionProfileSelect.disabled = true;
    elements.linkSessionProfileButton.disabled = true;
    return;
  }
  elements.sessionProfileSelect.append(new Option("選擇車輛與版本", ""));
  for (const { profile, revision } of state.revisionTargets) {
    elements.sessionProfileSelect.append(new Option(
      `${profile.name} · ${revision.label} · ${formatDateTime(revision.savedAt)}`,
      revisionTargetValue(profile.id, revision.revisionId)
    ));
  }
  const selectedValue = selectedProfileId && selectedRevisionId
    ? revisionTargetValue(selectedProfileId, selectedRevisionId)
    : "";
  elements.sessionProfileSelect.value = state.revisionTargets.some(({ profile, revision }) =>
    revisionTargetValue(profile.id, revision.revisionId) === selectedValue)
    ? selectedValue
    : "";
  elements.sessionProfileSelect.disabled = !state.loadedSessionId;
  updateSessionProfileLinkState();
}

function updateSessionProfileLinkState() {
  elements.linkSessionProfileButton.disabled = !state.loadedSessionId || !elements.sessionProfileSelect.value;
}

async function linkLoadedSessionProfile() {
  const sessionId = state.loadedSessionId;
  const target = parseRevisionTarget(elements.sessionProfileSelect.value);
  if (!sessionId || !target.profileId || !target.revisionId) return;
  elements.linkSessionProfileButton.disabled = true;
  elements.linkSessionProfileButton.textContent = "正在連結";
  try {
    const session = await api.linkSessionProfile(sessionId, target);
    state.loadedSession = session;
    updateSession(session);
    await refreshSessions();
    log("已將賽事連結到指定調校版本；此操作不代表該版本在比賽當時已套用。");
  } catch (error) {
    log(error.message, true);
  } finally {
    elements.linkSessionProfileButton.textContent = "連結此版本";
    updateSessionProfileLinkState();
  }
}

function formatObservedVehicle(signature) {
  if (!signature?.ordinal) return "舊紀錄未保存識別資料";
  const classes = ["D", "C", "B", "A", "S1", "S2", "X"];
  const drives = ["FWD", "RWD", "AWD"];
  return `#${signature.ordinal} · ${classes[signature.class] ?? "-"} ${signature.performanceIndex ?? "-"} · ${drives[signature.drivetrainType] ?? "-"}`;
}

function formatVehicleMatchStatus(context) {
  const labels = {
    detached: "錄製時未掛鉤",
    "manual-exact": "賽前人工掛鉤 · 辨識相符",
    "manual-build-mismatch": "賽前人工掛鉤 · 改裝不符",
    "manual-model-mismatch": "賽前人工掛鉤 · 車型不符",
    "manual-unverified": "賽前人工掛鉤 · 未驗證",
    "missing-profile": "掛鉤配置已遺失",
    "missing-revision": "掛鉤版本已遺失",
    "post-race-manual": "賽後人工連結",
    "manually-linked": "賽後人工連結"
  };
  return labels[context?.linkStatus ?? context?.matchStatus] ?? "舊紀錄未驗證";
}

async function handleSessionEvent(session) {
  if (!session) {
    updateSession(session);
    return;
  }

  const isNewActiveSession = !session.endedAt && session.id !== state.currentSessionId;
  if (isNewActiveSession) {
    state.liveFrames = [];
    state.latestLiveFrame = null;
    state.replay = null;
    state.selectedFrameIndex = 0;
    clearReplayControls();
    renderFindings([]);
    renderQuality(null);
    setMode("live");
    log("自動錄製已開始。");
  }

  state.loadedSessionId = session.endedAt ? session.id : state.loadedSessionId;
  updateSession(session);

  if (session.endedAt) {
    state.findings = session.summary?.findings ?? [];
    renderQuality(session.summary?.quality ?? null);
    setReplay(session.summary?.replay ?? null);
    renderFindings(state.findings);
    await refreshSessions();
    setMode("review");
    log("自動錄製已儲存。");
  }
}

async function saveLoadedSessionName() {
  const sessionId = state.loadedSessionId ?? state.currentSessionId;
  if (!sessionId) {
    log("請先載入賽事，再儲存名稱。", true);
    return;
  }

  try {
    const session = await api.updateSessionName(sessionId, elements.reviewNameInput.value);
    state.loadedSessionId = session.id;
    updateSession(session);
    await refreshSessions();
    renderSessionList();
    log("紀錄名稱已儲存。");
  } catch (error) {
    log(error.message, true);
  }
}

async function refreshSessions() {
  try {
    state.sessions = await api.listSessions();
    renderSessionList();
  } catch (error) {
    log(error.message, true);
  }
}

function renderSessionList() {
  elements.sessionList.replaceChildren();
  const visibleSessions = filteredSessions();
  const totalBytes = state.sessions.reduce((sum, session) => sum + Number(session.sizeBytes ?? 0), 0);
  elements.historyMeta.textContent = `顯示 ${visibleSessions.length} / ${state.sessions.length} 筆賽事。`;
  elements.storageSummary.textContent = `目前紀錄占用 ${formatBytes(totalBytes)}；新賽事會壓縮保存。`;

  if (!visibleSessions.length) {
    const empty = document.createElement("p");
    empty.textContent = state.sessions.length ? "沒有符合目前篩選條件的賽事。" : "尚無已錄製賽事。";
    elements.sessionList.append(empty);
    return;
  }

  for (const session of visibleSessions) {
    const item = document.createElement("button");
    item.type = "button";
    item.className = "session-item";
    item.classList.toggle("is-active", session.id === state.loadedSessionId);
    item.classList.toggle("is-archived", Boolean(session.metadata?.archived));
    item.dataset.sessionId = session.id;

    const title = document.createElement("strong");
    const meta = document.createElement("span");
    const time = document.createElement("span");
    const context = document.createElement("span");
    const badges = document.createElement("div");
    meta.className = "session-item-meta";
    badges.className = "session-item-badges";
    title.textContent = session.metadata?.name || session.id;
    const quality = session.metadata?.quality;
    const qualityLabel = session.metadata?.analysisSchema === CURRENT_SUMMARY_SCHEMA
      ? formatQualityLabel(quality)
      : "載入後重新分析";
    meta.textContent = `${formatBytes(session.sizeBytes ?? 0)} · ${qualityLabel} · ${formatSessionDuration(session)}${session.storageOrigin === "legacy" ? " · 舊版原位置" : ""}`;
    const snapshot = session.metadata?.tuningContext?.snapshot;
    const vehicleContext = session.metadata?.vehicleContext;
    const vehicleName = vehicleContext?.linkedProfile?.name || snapshot?.vehicle?.vehicleName || vehicleContext?.observedLabel || "未連結車輛";
    const tuningContext = session.metadata?.tuningContext;
    const review = session.metadata?.review ?? {};
    context.textContent = [vehicleName, review.trackName, review.testPurpose].filter(Boolean).join(" · ");
    time.textContent = `${formatDateTime(session.startedAt)} · ${session.metadata?.archived ? "已封存" : session.endedAt ? "已完成" : "錄製中"}`;
    const matchStatus = vehicleContext?.linkStatus ?? vehicleContext?.matchStatus ?? "detached";
    const matchBadge = document.createElement("span");
    matchBadge.className = "session-badge";
    if (matchStatus === "manual-exact") {
      matchBadge.classList.add("is-match");
      matchBadge.textContent = "錄製時車輛一致";
    } else if (["manual-build-mismatch", "manual-model-mismatch"].includes(matchStatus)) {
      matchBadge.classList.add("is-error");
      matchBadge.textContent = matchStatus === "manual-build-mismatch" ? "錄製時改裝不符" : "錄製時車型不符";
    } else {
      matchBadge.classList.add("is-warning");
      matchBadge.textContent = "錄製時未驗證";
    }
    const linkBadge = document.createElement("span");
    linkBadge.className = "session-badge";
    if (tuningContext?.linkOrigin === "manual-pre-race" && tuningContext?.appliedAtCapture !== false) {
      linkBadge.classList.add("is-match");
      linkBadge.textContent = "賽前版本快照";
    } else if (tuningContext?.linkOrigin === "post-race" || tuningContext?.appliedAtCapture === false) {
      linkBadge.classList.add("is-warning");
      linkBadge.textContent = "賽後連結";
    } else {
      linkBadge.classList.add("is-warning");
      linkBadge.textContent = "無可驗證版本";
    }
    badges.append(matchBadge, linkBadge);
    item.append(title, badges, context, meta, time);
    item.addEventListener("click", () => loadHistorySession(session.id));
    elements.sessionList.append(item);
  }
}

async function loadHistorySession(sessionId) {
  try {
    const session = await api.loadSession(sessionId);
    state.loadedSessionId = session.id;
    updateSession(session);
    state.findings = session.summary?.findings ?? [];
    renderQuality(session.summary?.quality ?? null);
    setReplay(session.summary?.replay ?? null);
    renderFindings(state.findings);
    await refreshSessions();
    setMode("review");
    log(`已載入 ${session.id}。`);
  } catch (error) {
    log(error.message, true);
  }
}

function setReplay(replay) {
  stopReplayPlayback();
  state.replay = replay;
  state.selectedLap = "all";
  state.selectedFrameIndex = 0;
  state.cornerSegments = replay?.frames?.length ? detectCornerSegments(replay.frames, replay.laps ?? []) : [];
  resetMapView({ render: false });

  if (!replay || !replay.frames?.length) {
    renderReplayEmpty();
    return;
  }

  elements.playReplayButton.disabled = false;

  elements.lapSelect.replaceChildren();
  elements.lapSelect.append(new Option("全場", "all"));
  for (const [index, lap] of replay.laps.entries()) {
    elements.lapSelect.append(new Option(`${formatLapLabel(lap)} ${formatLapDuration(lap)}`, String(index)));
  }
  elements.lapSelect.disabled = replay.laps.length === 0;

  renderChannelAvailability(replay.channels);
  renderTrackAnalysis(replay.trackAnalysis);
  updateTimelineRange();
  renderReplayFrame(0);
}

function renderReplayEmpty() {
  stopReplayPlayback();
  clearReplayControls();
  elements.replayMeta.textContent = "等待已錄製的 FH6 遙測資料。";
  elements.currentFrameLabel.textContent = "影格 0";
  if (state.mode === "review") {
    renderFrame(emptyFrame(), "無影格");
  }
  drawCurrentMap();
  drawCurrentElevation();
  renderEventMarkers();
  renderTrackAnalysis(null);
  updateMapFocusControls();
}

function renderTrackAnalysis(analysis) {
  const typeLabels = { large: "大彎", medium: "中彎", small: "小彎" };
  const confidenceLabels = { high: "高", medium: "中", low: "低" };
  if (!analysis || analysis.status !== "ready") {
    elements.trackAnalysisScope.textContent = analysis?.reason ?? "等待完整賽道路徑";
    elements.trackBalanceValue.textContent = "-";
    elements.dominantCornerValue.textContent = "-";
    elements.cornerCountsValue.textContent = "大 0 · 中 0 · 小 0";
    elements.trackConfidenceValue.textContent = "資料不足";
    elements.trackAnalysis.dataset.status = "empty";
    return;
  }

  const straightPct = Math.round((analysis.straight?.ratio ?? 0) * 100);
  const cornerPct = Math.round((analysis.corners?.ratio ?? 0) * 100);
  const types = analysis.corners?.types ?? {};
  elements.trackAnalysisScope.textContent = `${analysis.scope?.label ?? "代表路段"} · ${formatDistance(analysis.analyzedDistanceM)}`;
  elements.trackBalanceValue.textContent = `${straightPct}% / ${cornerPct}%`;
  elements.trackBalanceValue.title = `依沿賽道距離計算：直線 ${straightPct}%，彎道 ${cornerPct}%`;
  elements.dominantCornerValue.textContent = typeLabels[analysis.corners?.dominantType] ?? "-";
  elements.dominantCornerValue.title = "依彎道數量判定；同數量時以彎道路程較長者優先";
  elements.cornerCountsValue.textContent = `大 ${types.large?.count ?? 0} · 中 ${types.medium?.count ?? 0} · 小 ${types.small?.count ?? 0}`;
  elements.cornerCountsValue.title = "幾何半徑：小彎 <65 m、中彎 65–130 m、大彎 130–285 m";
  elements.trackConfidenceValue.textContent = `${confidenceLabels[analysis.confidence] ?? "低"} · 覆蓋 ${Math.round((analysis.coverageRatio ?? 0) * 100)}%`;
  elements.trackConfidenceValue.title = "以代表圈的連續有效路徑覆蓋率、距離與取樣點數評估";
  elements.trackAnalysis.dataset.status = "ready";
}

function clearReplayControls() {
  elements.replaySlider.disabled = true;
  elements.replaySlider.min = "0";
  elements.replaySlider.max = "0";
  elements.replaySlider.value = "0";
  elements.replayStartLabel.textContent = "0:00.000";
  elements.replayEndLabel.textContent = "0:00.000";
  elements.lapSelect.disabled = true;
  elements.lapSelect.replaceChildren(new Option("全場", "all"));
  elements.playReplayButton.disabled = true;
  elements.previousEventButton.disabled = true;
  elements.nextEventButton.disabled = true;
  elements.elevationValue.textContent = "-";
  elements.slopeValue.textContent = "沒有高度資料";
  elements.mapFocusSelect.replaceChildren(new Option("全賽道", "full"));
  elements.mapFocusSelect.disabled = true;
  elements.resetMapViewButton.hidden = true;
}

function updateTimelineRange() {
  if (!state.replay?.frames?.length) {
    clearReplayControls();
    return;
  }

  const { min, max } = selectedFrameRange();
  elements.replaySlider.disabled = false;
  elements.replaySlider.min = String(min);
  elements.replaySlider.max = String(max);
  elements.replaySlider.value = String(min);
  elements.replayStartLabel.textContent = formatDuration(state.replay.frames[min]?.elapsedMs ?? 0);
  elements.replayEndLabel.textContent = formatDuration(state.replay.frames[max]?.elapsedMs ?? 0);
  rebuildMapFocusOptions();
  renderEventMarkers();
  drawCurrentElevation();
}

function renderReplayFrame(frameIndex) {
  if (!state.replay?.frames?.length) {
    return;
  }

  const clampedIndex = clampFrame(frameIndex, selectedLap());
  const frame = state.replay.frames[clampedIndex];
  state.selectedFrameIndex = clampedIndex;
  elements.replaySlider.value = String(clampedIndex);
  elements.currentFrameLabel.textContent = `影格 ${frame.sourceIndex}`;
  elements.replayMeta.textContent = `${frame.lapNumber ? `第 ${frame.lapNumber} 圈` : "全場"} ${formatDuration(frame.elapsedMs)} ${formatLapTime(frame.lapTimeSeconds)}`;
  renderFrame(frame, "回放");
  drawCurrentMap();
  drawCurrentElevation();
}

function toggleReplayPlayback() {
  if (state.playbackTimer) {
    stopReplayPlayback();
    return;
  }
  if (!state.replay?.frames?.length) return;
  const { max } = selectedFrameRange();
  if (state.selectedFrameIndex >= max) {
    renderReplayFrame(selectedFrameRange().min);
  }
  elements.playReplayButton.textContent = "暫停";
  scheduleNextReplayFrame();
}

function scheduleNextReplayFrame() {
  const { max } = selectedFrameRange();
  if (!state.replay?.frames?.length || state.selectedFrameIndex >= max || !state.viewActive) {
    stopReplayPlayback();
    return;
  }
  const current = state.replay.frames[state.selectedFrameIndex];
  const next = state.replay.frames[state.selectedFrameIndex + 1];
  const speed = Math.max(0.25, Number(elements.playbackSpeedSelect.value) || 1);
  const delayMs = Math.max(16, Math.min(250, ((next?.elapsedMs ?? 0) - (current?.elapsedMs ?? 0)) / speed || 16));
  state.playbackTimer = window.setTimeout(() => {
    state.playbackTimer = null;
    renderReplayFrame(state.selectedFrameIndex + 1);
    scheduleNextReplayFrame();
  }, delayMs);
}

function stopReplayPlayback() {
  if (state.playbackTimer) window.clearTimeout(state.playbackTimer);
  state.playbackTimer = null;
  elements.playReplayButton.textContent = "播放";
}

function evidenceSourceIndexes() {
  return visibleEvidenceEvents().map((event) => event.evidence.startSourceIndex);
}

function jumpToAdjacentEvent(direction) {
  const events = visibleEvidenceEvents();
  if (!events.length || !state.replay?.frames?.length) return;
  const currentFrame = state.selectedFrameIndex;
  const target = direction > 0
    ? events.find((event) => event.startFrame > currentFrame) ?? events[0]
    : [...events].reverse().find((event) => event.startFrame < currentFrame) ?? events.at(-1);
  jumpToEvidenceEvent(target);
}

function jumpToSourceIndex(sourceIndex, event = null) {
  if (!state.replay?.frames?.length || !Number.isFinite(sourceIndex)) return;
  stopReplayPlayback();
  const closestIndex = closestFrameIndexForSource(sourceIndex);
  selectLapContainingFrame(closestIndex);
  renderReplayFrame(closestIndex);
  if (event) focusMapOnEvent(event);
}

function renderEventMarkers() {
  elements.eventMarkers.replaceChildren();
  const events = visibleEvidenceEvents();
  if (!events.length) {
    const empty = document.createElement("span");
    empty.className = "event-marker-empty";
    empty.textContent = "目前範圍沒有判讀事件";
    elements.eventMarkers.append(empty);
    elements.previousEventButton.disabled = true;
    elements.nextEventButton.disabled = true;
    return;
  }

  const range = selectedFrameRange();
  const frameSpan = Math.max(1, range.max - range.min);
  const railWidth = Math.max(160, elements.eventMarkers.clientWidth || 900);
  const items = events.map((event) => {
    const startRatio = clamp((event.startFrame - range.min) / frameSpan, 0, 1);
    const endRatio = clamp((event.endFrame - range.min) / frameSpan, startRatio, 1);
    const startPx = startRatio * railWidth;
    return {
      event,
      startPx,
      endPx: Math.max(startPx + 8, endRatio * railWidth)
    };
  });

  for (const group of clusterEventItems(items, railWidth)) {
    const marker = document.createElement("button");
    marker.type = "button";
    marker.className = "event-marker";
    marker.classList.toggle("is-warn", group.items.some((item) => item.event.finding.severity === "warn"));
    marker.classList.toggle("is-cluster", group.items.length > 1);
    const markerWidth = Math.max(group.items.length > 1 ? 24 : 8, group.endPx - group.startPx);
    const widthRatio = clamp(markerWidth / railWidth, 0, 1);
    const leftRatio = clamp(group.startPx / railWidth, 0, 1 - widthRatio);
    marker.style.left = `${leftRatio * 100}%`;
    marker.style.width = `${widthRatio * 100}%`;
    marker.textContent = group.items.length > 1 ? String(group.items.length) : "";
    const titles = [...new Set(group.items.map((item) => item.event.finding.title))];
    const firstEvent = group.items[0].event;
    const time = formatDuration(state.replay.frames[firstEvent.startFrame]?.elapsedMs ?? 0);
    marker.title = `${titles.slice(0, 3).join("、")}${titles.length > 3 ? "…" : ""} · ${time}${group.items.length > 1 ? ` · ${group.items.length} 個事件` : ""}`;
    marker.setAttribute("aria-label", marker.title);
    marker.addEventListener("click", () => jumpToEvidenceEvent(firstEvent));
    elements.eventMarkers.append(marker);
  }
  elements.previousEventButton.disabled = false;
  elements.nextEventButton.disabled = false;
}

function visibleEvidenceEvents(range = selectedFrameRange()) {
  if (!state.replay?.frames?.length) return [];
  const events = [];
  for (const [findingIndex, finding] of state.findings.entries()) {
    for (const [evidenceIndex, evidence] of (finding.evidence ?? []).entries()) {
      if (!Number.isFinite(evidence.startSourceIndex)) continue;
      const startFrame = closestFrameIndexForSource(evidence.startSourceIndex);
      const endFrame = Number.isFinite(evidence.endSourceIndex)
        ? closestFrameIndexForSource(evidence.endSourceIndex)
        : startFrame;
      if (endFrame < range.min || startFrame > range.max) continue;
      events.push({
        id: `event-${findingIndex}-${evidenceIndex}`,
        finding,
        evidence,
        startFrame: Math.max(range.min, startFrame),
        endFrame: Math.min(range.max, Math.max(startFrame, endFrame))
      });
    }
  }
  return events.sort((left, right) => left.startFrame - right.startFrame || left.endFrame - right.endFrame);
}

function clusterEventItems(items, railWidth) {
  const groups = [];
  const gap = railWidth < 520 ? 16 : 12;
  for (const item of items) {
    const group = groups.at(-1);
    if (group && item.startPx <= group.endPx + gap) {
      group.items.push(item);
      group.endPx = Math.max(group.endPx, item.endPx);
    } else {
      groups.push({ items: [item], startPx: item.startPx, endPx: item.endPx });
    }
  }
  return groups;
}

function closestFrameIndexForSource(sourceIndex) {
  const frames = state.replay?.frames ?? [];
  if (!frames.length) return 0;
  let low = 0;
  let high = frames.length - 1;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    const value = frames[middle].sourceIndex ?? middle;
    if (value < sourceIndex) low = middle + 1;
    else high = middle;
  }
  if (low > 0) {
    const before = frames[low - 1].sourceIndex ?? low - 1;
    const current = frames[low].sourceIndex ?? low;
    if (Math.abs(before - sourceIndex) <= Math.abs(current - sourceIndex)) return low - 1;
  }
  return low;
}

function selectLapContainingFrame(frameIndex) {
  if (state.selectedLap === "all") return;
  const current = selectedLap();
  if (current && frameIndex >= current.startFrame && frameIndex <= current.endFrame) return;
  const lapIndex = (state.replay?.laps ?? []).findIndex(
    (lap) => frameIndex >= lap.startFrame && frameIndex <= lap.endFrame
  );
  state.selectedLap = lapIndex >= 0 ? String(lapIndex) : "all";
  elements.lapSelect.value = state.selectedLap;
  resetMapView({ render: false });
  updateTimelineRange();
}

function jumpToEvidenceEvent(event) {
  if (!event) return;
  jumpToSourceIndex(event.evidence.startSourceIndex, event);
}

function renderFrame(frame, modeLabel) {
  const safeFrame = frame ?? emptyFrame();
  const speed = formatNumber(safeFrame.motion.speedKph, 1);
  const rpm = formatNumber(safeFrame.engine.rpm, 0);
  const throttle = formatNumber(safeFrame.inputs.throttlePct, 0);
  const brake = formatNumber(safeFrame.inputs.brakePct, 0);
  setText(elements.speedValue, speed);
  setText(elements.gearValue, safeFrame.inputs.gear ?? "-");
  setText(elements.rpmValue, rpm);
  setText(elements.rpmPctValue, formatNumber(safeFrame.engine.rpmPct, 0));
  setText(elements.powerValue, formatNumber(safeFrame.engine.powerHp, 0));
  setText(elements.torqueValue, formatNumber(safeFrame.engine.torqueNm, 0));
  setText(elements.boostValue, formatBoost(safeFrame.engine.boost));
  setText(elements.fuelValue, formatFuel(safeFrame.engine.fuel));
  setText(elements.throttleValue, throttle);
  setText(elements.brakeValue, brake);
  setText(elements.clutchValue, formatNumber(safeFrame.inputs.clutchPct, 0));
  setText(elements.handbrakeValue, formatNumber(safeFrame.inputs.handbrakePct, 0));
  setText(elements.steerValue, formatNumber(safeFrame.inputs.steerPct, 0));
  setText(elements.drivingLineValue, formatSignedInteger(safeFrame.inputs.normalizedDrivingLine));
  setText(elements.aiBrakeValue, formatSignedInteger(safeFrame.inputs.normalizedAIBrakeDifference));
  setText(elements.lapRaceValue, formatLapRace(safeFrame));
  setText(elements.currentLapValue, formatSeconds(safeFrame.lapTimeSeconds));
  setText(elements.bestLastLapValue, `${formatSeconds(safeFrame.bestLapSeconds)} / ${formatSeconds(safeFrame.lastLapSeconds)}`);
  setText(elements.raceTimeValue, formatSeconds(safeFrame.raceTimeSeconds));
  setText(elements.distanceValue, formatDistance(safeFrame.distanceM));
  setText(elements.carClassValue, formatCarClassAndPi(safeFrame.car));
  setText(elements.drivetrainValue, formatDrivetrainAndCylinders(safeFrame.car));
  setText(elements.latLongGValue, `${formatOptional(safeFrame.motion.accelerationG?.x, 2)} / ${formatOptional(safeFrame.motion.accelerationG?.z, 2)}`);
  setText(elements.verticalGValue, formatOptional(safeFrame.motion.accelerationG?.y, 2));
  setText(elements.velocityValue, formatVector(safeFrame.motion.velocity, 1));
  setText(elements.angularVelocityValue, formatVector(safeFrame.motion.angularVelocity, 2));
  setText(elements.yawValue, formatDegrees(safeFrame.orientation.yaw));
  setText(elements.pitchRollValue, `${formatDegrees(safeFrame.orientation.pitch)} / ${formatDegrees(safeFrame.orientation.roll)}`);
  setText(elements.quickSpeedValue, speed);
  setText(elements.quickGearValue, safeFrame.inputs.gear ?? "-");
  setText(elements.quickRpmValue, rpm);
  setText(elements.quickThrottleValue, throttle);
  setText(elements.quickBrakeValue, brake);
  setText(elements.quickLatGValue, formatOptional(safeFrame.motion.accelerationG?.x, 2));
  setText(elements.quickLapDeltaValue, formatLapDelta(safeFrame.lastLapSeconds, safeFrame.bestLapSeconds));
  setText(elements.quickWheelValue, formatWheelStatus(safeFrame.wheels));

  for (const card of wheelCards) {
    const wheelKey = card.dataset.wheel;
    const wheel = safeFrame.wheels[wheelKey] ?? {};
    for (const [key, , unit, digits, type] of WHEEL_FIELDS) {
      const valueNode = card.querySelector(`[data-wheel-field="${key}"]`);
      const value = wheel[key];
      valueNode.textContent = formatWheelValue(value, unit, digits, type);
      valueNode.classList.toggle("unavailable", value === null || value === undefined);
    }
  }

  elements.sourceModeLabel.textContent = modeLabel;
  if (state.mode === "live") drawLiveVisuals(safeFrame, true);
}

function drawLiveVisuals(frame, rememberTrace) {
  if (rememberTrace) {
    state.inputTrace.push({
      throttle: numberOrNull(frame.inputs?.throttlePct),
      brake: numberOrNull(frame.inputs?.brakePct),
      steer: numberOrNull(frame.inputs?.steerPct)
    });
    if (state.inputTrace.length > 180) state.inputTrace.splice(0, state.inputTrace.length - 180);
  }
  drawGripCircle(frame);
  drawInputTrace();
  renderAxleBalance(frame);
}

function drawGripCircle(frame) {
  const canvas = elements.gripCanvas;
  const context = canvas?.getContext("2d");
  if (!context) return;
  const width = canvas.width;
  const height = canvas.height;
  const centerX = width / 2;
  const centerY = height / 2;
  const radius = Math.min(width, height) * 0.4;
  const lateral = numberOrNull(frame.motion?.accelerationG?.x) ?? 0;
  const longitudinal = numberOrNull(frame.motion?.accelerationG?.z) ?? 0;
  context.clearRect(0, 0, width, height);
  context.strokeStyle = themeColor("--canvas-line-muted", "rgba(154,169,189,.3)");
  context.lineWidth = 1;
  for (const ratio of [0.5, 1]) {
    context.beginPath();
    context.arc(centerX, centerY, radius * ratio, 0, Math.PI * 2);
    context.stroke();
  }
  context.beginPath();
  context.moveTo(centerX - radius, centerY);
  context.lineTo(centerX + radius, centerY);
  context.moveTo(centerX, centerY - radius);
  context.lineTo(centerX, centerY + radius);
  context.stroke();
  const scale = radius / 2;
  const dotX = centerX + clamp(lateral, -2, 2) * scale;
  const dotY = centerY + clamp(longitudinal, -2, 2) * scale;
  context.fillStyle = themeColor("--accent-strong", "#22d3ee");
  context.beginPath();
  context.arc(dotX, dotY, 6, 0, Math.PI * 2);
  context.fill();
  context.strokeStyle = themeColor("--canvas-marker-stroke", "#07111f");
  context.lineWidth = 2;
  context.stroke();
  elements.gripVectorLabel.textContent = `${lateral.toFixed(2)} / ${longitudinal.toFixed(2)} G`;
}

function drawInputTrace() {
  const canvas = elements.inputTraceCanvas;
  const context = canvas?.getContext("2d");
  if (!context) return;
  const width = canvas.width;
  const height = canvas.height;
  context.clearRect(0, 0, width, height);
  context.strokeStyle = themeColor("--canvas-line-muted", "rgba(154,169,189,.3)");
  context.lineWidth = 1;
  for (const ratio of [0.25, 0.5, 0.75]) {
    context.beginPath();
    context.moveTo(0, height * ratio);
    context.lineTo(width, height * ratio);
    context.stroke();
  }
  const channels = [
    ["throttle", themeColor("--ok", "#22c55e"), (value) => value],
    ["brake", themeColor("--danger", "#f87171"), (value) => value],
    ["steer", themeColor("--accent-strong", "#22d3ee"), (value) => (value + 100) / 2]
  ];
  for (const [key, color, normalize] of channels) {
    context.strokeStyle = color;
    context.lineWidth = 2;
    context.beginPath();
    let started = false;
    for (const [index, point] of state.inputTrace.entries()) {
      const raw = numberOrNull(point[key]);
      if (raw === null) continue;
      const x = state.inputTrace.length <= 1 ? width : index / (state.inputTrace.length - 1) * width;
      const y = height - clamp(normalize(raw), 0, 100) / 100 * height;
      if (!started) {
        context.moveTo(x, y);
        started = true;
      } else {
        context.lineTo(x, y);
      }
    }
    context.stroke();
  }
}

function renderAxleBalance(frame) {
  const front = averageFrameWheelValue(frame.wheels, ["frontLeft", "frontRight"], "combinedSlip");
  const rear = averageFrameWheelValue(frame.wheels, ["rearLeft", "rearRight"], "combinedSlip");
  if (front === null || rear === null) {
    elements.balanceLabel.textContent = "等待輪胎資料";
    elements.balanceInterpretation.textContent = "有彎道負載後會提示轉向不足或過度轉向趨勢。";
    elements.balanceCursor.style.left = "50%";
    return;
  }
  const delta = front - rear;
  elements.balanceCursor.style.left = `${clamp(50 + delta / 0.6 * 50, 0, 100)}%`;
  elements.balanceLabel.textContent = `前 ${front.toFixed(2)} / 後 ${rear.toFixed(2)}`;
  const inCorner = Math.abs(numberOrNull(frame.inputs?.steerPct) ?? 0) > 20 ||
    Math.abs(numberOrNull(frame.motion?.accelerationG?.x) ?? 0) > 0.2;
  elements.balanceInterpretation.textContent = !inCorner
    ? "目前彎道負載不足，不判定轉向平衡。"
    : delta > 0.15
      ? "前軸滑移較高：有轉向不足趨勢。"
      : delta < -0.2
        ? "後軸滑移較高：有過度轉向趨勢。"
        : "前後軸滑移接近，暫無明顯失衡。";
}

function averageFrameWheelValue(wheels, keys, field) {
  const values = keys.map((key) => numberOrNull(wheels?.[key]?.[field])).filter((value) => value !== null);
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

function formatLapDelta(lastLapSeconds, bestLapSeconds) {
  const last = numberOrNull(lastLapSeconds);
  const best = numberOrNull(bestLapSeconds);
  if (last === null || best === null || last <= 0 || best <= 0) return "-";
  const delta = last - best;
  return `${delta >= 0 ? "+" : ""}${delta.toFixed(3)} s`;
}

function buildWheelCards() {
  for (const card of wheelCards) {
    const list = card.querySelector("dl");
    list.replaceChildren();
    for (const [key, label] of WHEEL_FIELDS) {
      const row = document.createElement("div");
      const term = document.createElement("dt");
      const value = document.createElement("dd");
      term.textContent = label;
      value.textContent = "-";
      value.dataset.wheelField = key;
      row.append(term, value);
      list.append(row);
    }
  }
}

function selectedLap() {
  if (!state.replay || state.selectedLap === "all") {
    return null;
  }
  return state.replay.laps[Number(state.selectedLap)] ?? null;
}

function selectedFrameRange() {
  if (!state.replay?.frames?.length) {
    return { min: 0, max: 0 };
  }

  const lap = selectedLap();
  if (lap) {
    return {
      min: Math.max(0, lap.startFrame),
      max: Math.min(state.replay.frames.length - 1, lap.endFrame)
    };
  }

  return {
    min: 0,
    max: state.replay.frames.length - 1
  };
}

function createFullMapView() {
  return {
    mode: "full",
    focusId: "full",
    label: "完整賽道",
    bounds: null,
    startFrame: null,
    endFrame: null,
    apexFrame: null,
    contextStartFrame: null,
    contextEndFrame: null
  };
}

function resetMapView({ render = true } = {}) {
  state.mapView = createFullMapView();
  updateMapFocusControls();
  if (render) drawCurrentMap();
}

function updateMapFocusControls() {
  const available = state.mode === "review" && Boolean(state.replay?.frames?.length);
  elements.mapFocusSelect.disabled = !available;
  if (!available) {
    elements.mapFocusStatus.textContent = state.mode === "live" ? "即時顯示完整路線" : "等待賽道路線資料";
    elements.resetMapViewButton.hidden = true;
    return;
  }
  const optionExists = Array.from(elements.mapFocusSelect.options).some(
    (option) => option.value === state.mapView.focusId
  );
  elements.mapFocusSelect.value = optionExists ? state.mapView.focusId : "full";
  elements.mapFocusStatus.textContent = state.mapView.label;
  elements.resetMapViewButton.hidden = state.mapView.mode === "full";
}

function rebuildMapFocusOptions() {
  const previousFocus = state.mapView.focusId;
  elements.mapFocusSelect.replaceChildren(new Option("全賽道", "full"));
  if (!state.replay?.frames?.length) {
    updateMapFocusControls();
    return;
  }

  const corners = visibleCornerSegments();
  if (corners.length) {
    const group = document.createElement("optgroup");
    group.label = "彎道";
    for (const corner of corners) group.append(new Option(corner.label, corner.id));
    elements.mapFocusSelect.append(group);
  }

  const events = visibleEvidenceEvents();
  if (events.length) {
    const group = document.createElement("optgroup");
    group.label = "判讀事件";
    for (const event of events.slice(0, 100)) {
      const time = formatDuration(state.replay.frames[event.startFrame]?.elapsedMs ?? 0);
      group.append(new Option(`${time} · ${event.finding.title}`, event.id));
    }
    elements.mapFocusSelect.append(group);
  }

  const focusStillVisible = Array.from(elements.mapFocusSelect.options).some(
    (option) => option.value === previousFocus
  );
  if (!focusStillVisible && state.mapView.mode !== "full") state.mapView = createFullMapView();
  updateMapFocusControls();
}

function selectMapFocus(focusId) {
  if (focusId === "full") {
    resetMapView();
    return;
  }
  const corner = visibleCornerSegments().find((item) => item.id === focusId);
  if (corner) {
    stopReplayPlayback();
    renderReplayFrame(corner.apexFrame);
    focusMapOnCorner(corner);
    return;
  }
  const event = visibleEvidenceEvents().find((item) => item.id === focusId);
  if (event) jumpToEvidenceEvent(event);
}

function focusMapOnEvent(event) {
  const durationMs = Math.max(
    0,
    (state.replay.frames[event.endFrame]?.elapsedMs ?? 0) -
      (state.replay.frames[event.startFrame]?.elapsedMs ?? 0)
  );
  focusMapSegment({
    mode: "event",
    focusId: event.id,
    label: `事件：${event.finding.title} · ${formatDuration(state.replay.frames[event.startFrame]?.elapsedMs ?? 0)}`,
    startFrame: event.startFrame,
    endFrame: event.endFrame,
    apexFrame: Math.round((event.startFrame + event.endFrame) / 2),
    contextMs: Math.max(2500, Math.min(5000, durationMs + 1800))
  });
}

function focusMapOnCorner(corner) {
  focusMapSegment({
    mode: "corner",
    focusId: corner.id,
    label: corner.label,
    startFrame: corner.startFrame,
    endFrame: corner.endFrame,
    apexFrame: corner.apexFrame,
    contextMs: 2200
  });
}

function focusMapSegment(segment) {
  if (!state.replay?.frames?.length) return;
  const context = contextualFrameRange(segment.startFrame, segment.endFrame, segment.contextMs);
  const frames = state.replay.frames.slice(context.min, context.max + 1).filter((frame) => hasPosition(frame.position));
  const bounds = paddedRouteBounds(safeRouteBounds(frames), 0.2, 32);
  state.mapView = {
    ...segment,
    bounds,
    contextStartFrame: context.min,
    contextEndFrame: context.max
  };
  updateMapFocusControls();
  drawCurrentMap();
}

function contextualFrameRange(startFrame, endFrame, contextMs) {
  const frames = state.replay?.frames ?? [];
  const startTime = (frames[startFrame]?.elapsedMs ?? 0) - contextMs;
  const endTime = (frames[endFrame]?.elapsedMs ?? 0) + contextMs;
  let min = Math.max(0, startFrame);
  let max = Math.min(frames.length - 1, endFrame);
  while (min > 0 && (frames[min - 1]?.elapsedMs ?? startTime) >= startTime) min -= 1;
  while (max < frames.length - 1 && (frames[max + 1]?.elapsedMs ?? endTime) <= endTime) max += 1;
  return { min, max };
}

function visibleCornerSegments(range = selectedFrameRange()) {
  return state.cornerSegments.filter(
    (corner) => corner.endFrame >= range.min && corner.startFrame <= range.max
  );
}

function detectCornerSegments(frames, laps = []) {
  if (!frames?.length) return [];
  const scopes = laps.length
    ? laps.map((lap, index) => ({ ...lap, scopeIndex: index }))
    : [{ startFrame: 0, endFrame: frames.length - 1, scopeIndex: 0, label: "" }];
  const corners = [];
  for (const scope of scopes) {
    const detected = detectCornersInRange(frames, scope.startFrame, scope.endFrame);
    for (const [index, corner] of detected.entries()) {
      const lapPrefix = laps.length > 1 ? `${formatLapLabel(scope)} · ` : "";
      const direction = corner.turnRadians >= 0 ? "左彎" : "右彎";
      const speedClass = corner.apexSpeedKph < 90 ? "低速" : corner.apexSpeedKph < 160 ? "中速" : "高速";
      corners.push({
        ...corner,
        id: `corner-${scope.scopeIndex}-${index}`,
        label: `${lapPrefix}第 ${index + 1} 彎 · ${direction} · ${speedClass} ${Math.round(corner.apexSpeedKph)} km/h`
      });
    }
  }
  return corners;
}

function detectCornersInRange(frames, startFrame, endFrame) {
  const corners = [];
  let active = null;
  const closeActive = () => {
    if (!active) return;
    const end = active.lastTurningFrame;
    const duration = (frames[end]?.elapsedMs ?? 0) - (frames[active.startFrame]?.elapsedMs ?? 0);
    if (duration >= 650 && (Math.abs(active.turnRadians) >= 0.14 || active.maxLateralG >= 0.28)) {
      corners.push({
        startFrame: active.startFrame,
        endFrame: end,
        apexFrame: active.apexFrame,
        apexSpeedKph: active.apexSpeedKph,
        turnRadians: active.turnRadians
      });
    }
    active = null;
  };

  for (let index = Math.max(startFrame + 1, 1); index <= endFrame; index += 1) {
    const previous = frames[index - 1];
    const frame = frames[index];
    if (!hasPosition(previous?.position) || !hasPosition(frame?.position) || isRouteDiscontinuity(previous, frame)) {
      closeActive();
      continue;
    }
    const deltaSeconds = Math.max(0.02, ((frame.elapsedMs ?? 0) - (previous.elapsedMs ?? 0)) / 1000 || 0.1);
    const turnRadians = frameTurnRadians(frames, index);
    const turnRate = Math.abs(turnRadians) / deltaSeconds;
    const lateralG = Math.abs(frame.motion?.accelerationG?.x ?? 0);
    const steer = Math.abs(frame.inputs?.steerPct ?? 0);
    const speed = Math.max(0, frame.motion?.speedKph ?? 0);
    const turning = speed >= 22 && (turnRate >= 0.08 || lateralG >= 0.22 || steer >= 28);

    if (turning) {
      if (!active) {
        active = {
          startFrame: Math.max(startFrame, index - 1),
          lastTurningFrame: index,
          lastTurningTime: frame.elapsedMs ?? 0,
          turnRadians: 0,
          maxLateralG: 0,
          apexFrame: index,
          apexSpeedKph: speed
        };
      }
      active.lastTurningFrame = index;
      active.lastTurningTime = frame.elapsedMs ?? active.lastTurningTime;
      active.turnRadians += turnRadians;
      active.maxLateralG = Math.max(active.maxLateralG, lateralG);
      if (speed < active.apexSpeedKph) {
        active.apexSpeedKph = speed;
        active.apexFrame = index;
      }
    } else if (active && (frame.elapsedMs ?? 0) - active.lastTurningTime > 550) {
      closeActive();
    }
  }
  closeActive();
  return corners;
}

function frameTurnRadians(frames, index) {
  const previous = frames[index - 1];
  const frame = frames[index];
  if (Number.isFinite(previous?.orientation?.yaw) && Number.isFinite(frame?.orientation?.yaw)) {
    return normalizeAngle(frame.orientation.yaw - previous.orientation.yaw);
  }
  const beforePrevious = frames[index - 2];
  if (!hasPosition(beforePrevious?.position)) return 0;
  const firstHeading = Math.atan2(
    previous.position.x - beforePrevious.position.x,
    previous.position.z - beforePrevious.position.z
  );
  const secondHeading = Math.atan2(
    frame.position.x - previous.position.x,
    frame.position.z - previous.position.z
  );
  return normalizeAngle(secondHeading - firstHeading);
}

function normalizeAngle(angle) {
  let value = angle;
  while (value > Math.PI) value -= Math.PI * 2;
  while (value < -Math.PI) value += Math.PI * 2;
  return value;
}

function clampFrame(frameIndex, lap) {
  const max = state.replay.frames.length - 1;
  if (!lap) {
    return Math.max(0, Math.min(max, frameIndex));
  }
  return Math.max(lap.startFrame, Math.min(lap.endFrame, frameIndex));
}

function rememberLiveFrame(frame) {
  if (!hasPosition(frame.position)) {
    return;
  }
  state.liveFrames.push(frame);
  if (state.liveFrames.length > 3600) {
    state.liveFrames.shift();
  }
}

function handleElevationPointer(event) {
  if (state.mode !== "review" || !state.replay?.frames?.length || elements.replaySlider.disabled) {
    return;
  }

  const rect = elements.elevationCanvas.getBoundingClientRect();
  const pad = elevationPadding();
  const drawableWidth = Math.max(1, rect.width - pad.left - pad.right);
  const x = clamp(event.clientX - rect.left - pad.left, 0, drawableWidth);
  const range = selectedFrameRange();
  const ratio = x / drawableWidth;
  renderReplayFrame(Math.round(range.min + ratio * (range.max - range.min)));
}

function handleTrackPointer(event) {
  const bounds = currentReplayMapBounds();
  if (state.mode !== "review" || !state.replay?.frames?.length || !bounds) {
    return;
  }

  const rect = elements.trackCanvas.getBoundingClientRect();
  const target = {
    x: event.clientX - rect.left,
    y: event.clientY - rect.top
  };
  const range = state.mapView.mode === "full"
    ? selectedFrameRange()
    : {
        min: state.mapView.contextStartFrame ?? selectedFrameRange().min,
        max: state.mapView.contextEndFrame ?? selectedFrameRange().max
      };
  let nearestIndex = null;
  let nearestDistance = Infinity;

  for (let index = range.min; index <= range.max; index += 1) {
    const frame = state.replay.frames[index];
    if (!hasPosition(frame?.position)) {
      continue;
    }

    const point = mapPoint(frame.position, bounds, elements.trackCanvas);
    const distance = Math.hypot(point.x - target.x, point.y - target.y);
    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearestIndex = index;
    }
  }

  if (nearestIndex !== null) {
    renderReplayFrame(nearestIndex);
  }
}

function drawCurrentElevation() {
  if (state.mode !== "review" || !state.replay?.frames?.length) {
    drawEmptyElevation();
    return;
  }

  const range = selectedFrameRange();
  const items = elevationItems(range);
  if (items.length < 2) {
    drawEmptyElevation();
    return;
  }

  const selectedItem = selectedElevationItem(items, state.selectedFrameIndex);
  drawElevationProfile(items, range, selectedItem);
  updateElevationReadout(selectedItem, items);
}

function drawElevationProfile(items, range, selectedItem) {
  elements.elevationEmptyState.classList.add("is-hidden");
  const canvas = elements.elevationCanvas;
  const ctx = prepareCanvas(canvas);
  const bounds = elevationBounds(items);
  drawElevationGrid(ctx, canvas, bounds);
  drawElevationPath(ctx, canvas, items, bounds, range);

  if (selectedItem) {
    drawElevationCursor(ctx, canvas, selectedItem, bounds, range);
  }
}

function drawEmptyElevation() {
  const canvas = elements.elevationCanvas;
  const ctx = prepareCanvas(canvas);
  drawElevationGrid(ctx, canvas, null);
  elements.elevationEmptyState.classList.remove("is-hidden");
  elements.elevationValue.textContent = "-";
  elements.slopeValue.textContent = "沒有高度資料";
}

function elevationItems(range) {
  const items = [];
  for (let index = range.min; index <= range.max; index += 1) {
    const frame = state.replay.frames[index];
    if (hasElevation(frame?.position)) {
      items.push({
        index,
        frame,
        height: frame.position.y
      });
    }
  }
  return items;
}

function selectedElevationItem(items, frameIndex) {
  let selected = null;
  let smallestDistance = Infinity;

  for (const item of items) {
    const distance = Math.abs(item.index - frameIndex);
    if (distance < smallestDistance) {
      selected = item;
      smallestDistance = distance;
    }
  }

  return selected;
}

function elevationBounds(items) {
  const heights = items.map((item) => item.height);
  let minY = Math.min(...heights);
  let maxY = Math.max(...heights);
  if (minY === maxY) {
    minY -= 1;
    maxY += 1;
  }
  return { minY, maxY, deltaM: maxY - minY };
}

function drawElevationGrid(ctx, canvas, bounds) {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const pad = elevationPadding();
  ctx.fillStyle = themeColor("--canvas-bg", "#0b1423");
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = themeColor("--canvas-grid", "rgba(226, 232, 240, 0.07)");
  ctx.lineWidth = 1;

  for (let row = 0; row <= 4; row += 1) {
    const y = pad.top + ((height - pad.top - pad.bottom) / 4) * row;
    ctx.beginPath();
    ctx.moveTo(pad.left, y);
    ctx.lineTo(width - pad.right, y);
    ctx.stroke();
  }

  if (bounds) {
    ctx.fillStyle = themeColor("--canvas-label", "rgba(226, 232, 240, 0.76)");
    ctx.font = "11px ui-monospace, SFMono-Regular, Consolas, monospace";
    ctx.textAlign = "right";
    ctx.fillText(`${bounds.maxY.toFixed(0)} m`, width - pad.right, pad.top + 10);
    ctx.fillText(`${bounds.minY.toFixed(0)} m`, width - pad.right, height - pad.bottom);
  }
}

function drawElevationPath(ctx, canvas, items, bounds, range) {
  const upColor = themeColor("--elevation-up", "#f2a23a");
  const downColor = themeColor("--elevation-down", "#55c8c0");
  const stableColor = themeColor("--accent-strong", "#7bd6e6");

  ctx.lineWidth = 2.2;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  for (let index = 1; index < items.length; index += 1) {
    const previous = items[index - 1];
    const current = items[index];
    const start = elevationPoint(previous, bounds, range, canvas);
    const end = elevationPoint(current, bounds, range, canvas);
    const delta = current.height - previous.height;
    ctx.strokeStyle = delta > 0.25 ? upColor : delta < -0.25 ? downColor : stableColor;
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(end.x, end.y);
    ctx.stroke();
  }
}

function drawElevationCursor(ctx, canvas, item, bounds, range) {
  const point = elevationPoint(item, bounds, range, canvas);
  const pad = elevationPadding();
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;

  ctx.strokeStyle = themeColor("--canvas-line-muted", "rgba(154, 169, 189, 0.3)");
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(point.x, pad.top);
  ctx.lineTo(point.x, height - pad.bottom);
  ctx.stroke();

  ctx.fillStyle = themeColor("--elevation-cursor", "#f5f7f8");
  ctx.strokeStyle = themeColor("--canvas-marker-stroke", "#07111f");
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(point.x, point.y, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = themeColor("--canvas-label", "rgba(226, 232, 240, 0.76)");
  ctx.font = "11px ui-monospace, SFMono-Regular, Consolas, monospace";
  ctx.textAlign = point.x > width - 90 ? "right" : "left";
  ctx.fillText(`${item.height.toFixed(1)} m`, point.x + (point.x > width - 90 ? -8 : 8), Math.max(14, point.y - 8));
}

function elevationPoint(item, bounds, range, canvas) {
  const pad = elevationPadding();
  const width = canvas.clientWidth - pad.left - pad.right;
  const height = canvas.clientHeight - pad.top - pad.bottom;
  const indexRange = Math.max(1, range.max - range.min);
  const heightRange = Math.max(1, bounds.maxY - bounds.minY);

  return {
    x: pad.left + ((item.index - range.min) / indexRange) * width,
    y: pad.top + (1 - (item.height - bounds.minY) / heightRange) * height
  };
}

function elevationPadding() {
  return { top: 16, right: 48, bottom: 18, left: 12 };
}

function updateElevationReadout(item, items) {
  if (!item) {
    elements.elevationValue.textContent = "-";
    elements.slopeValue.textContent = "沒有高度資料";
    return;
  }

  elements.elevationValue.textContent = `${item.height.toFixed(1)} m`;
  elements.slopeValue.textContent = formatSlope(slopeAroundItem(item, items));
}

function slopeAroundItem(item, items) {
  const offset = items.indexOf(item);
  const previous = offset > 0 ? items[offset - 1] : null;
  const next = offset < items.length - 1 ? items[offset + 1] : null;
  const reference = previous ?? next;

  if (!reference) {
    return null;
  }

  const deltaM = previous ? item.height - reference.height : reference.height - item.height;
  const distanceM = horizontalDistance(previous ? reference.frame.position : item.frame.position, previous ? item.frame.position : reference.frame.position);
  const percent = distanceM && distanceM > 0 ? (deltaM / distanceM) * 100 : null;
  return { deltaM, distanceM, percent };
}

function horizontalDistance(start, end) {
  if (!hasPosition(start) || !hasPosition(end)) {
    return null;
  }

  const dx = end.x - start.x;
  const dz = end.z - start.z;
  return Math.sqrt(dx * dx + dz * dz);
}

function drawCurrentMap() {
  if (state.mode === "review") {
    drawReplayMap();
  } else {
    drawLiveMap();
  }
}

function drawReplayMap() {
  const replay = state.replay;
  if (!replay?.frames?.length || !replay.bounds) {
    drawEmptyMap();
    return;
  }

  const allRoute = replay.frames.filter((frame) => hasPosition(frame.position));
  if (!allRoute.length) {
    drawEmptyMap();
    return;
  }

  const lap = selectedLap();
  const lapRoute = lap
    ? replay.frames.slice(lap.startFrame, lap.endFrame + 1).filter((frame) => hasPosition(frame.position))
    : allRoute;
  const selectedRoute = state.mapView.mode === "full"
    ? lapRoute
    : replay.frames
        .slice(state.mapView.contextStartFrame ?? 0, (state.mapView.contextEndFrame ?? replay.frames.length - 1) + 1)
        .filter((frame) => hasPosition(frame.position));
  const frame = replay.frames[state.selectedFrameIndex];
  const bounds = currentReplayMapBounds(lapRoute);
  drawRouteMap(allRoute, selectedRoute, bounds ?? replay.bounds, frame);
}

function currentReplayMapBounds(selectedRoute = null) {
  if (state.mapView.bounds) return state.mapView.bounds;
  if (!state.replay?.frames?.length) return null;
  const route = selectedRoute ?? (() => {
    const range = selectedFrameRange();
    return state.replay.frames.slice(range.min, range.max + 1).filter((frame) => hasPosition(frame.position));
  })();
  return safeRouteBounds(route) ?? state.replay.bounds ?? null;
}

function drawLiveMap() {
  if (!state.liveFrames.length) {
    drawEmptyMap();
    return;
  }

  const bounds = routeBounds(state.liveFrames);
  drawRouteMap(state.liveFrames, state.liveFrames, bounds, state.latestLiveFrame);
}

function drawRouteMap(allRoute, selectedRoute, bounds, frame) {
  elements.routeEmptyState.classList.add("is-hidden");
  const canvas = elements.trackCanvas;
  const ctx = prepareCanvas(canvas);
  drawGrid(ctx, canvas);
  drawSolidPath(ctx, allRoute, bounds, themeColor("--canvas-line-muted", "rgba(154, 169, 189, 0.3)"), 2);
  drawMetricPath(ctx, selectedRoute, bounds, state.mapMetric);
  drawRouteEndpoints(ctx, selectedRoute, bounds);
  if (state.mode === "review" && state.mapView.mode !== "full") {
    drawMapFocusMarkers(ctx, bounds);
  }

  if (frame && hasPosition(frame.position)) {
    drawCarMarker(ctx, frame, bounds);
  }
}

function drawEmptyMap() {
  const canvas = elements.trackCanvas;
  const ctx = prepareCanvas(canvas);
  drawGrid(ctx, canvas);
  elements.routeEmptyState.classList.remove("is-hidden");
}

function prepareCanvas(canvas) {
  const ratio = window.devicePixelRatio || 1;
  const width = Math.max(1, Math.floor(canvas.clientWidth * ratio));
  const height = Math.max(1, Math.floor(canvas.clientHeight * ratio));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
  return ctx;
}

function drawGrid(ctx, canvas) {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  ctx.fillStyle = themeColor("--canvas-bg", "#0b1423");
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = themeColor("--canvas-grid", "rgba(226, 232, 240, 0.07)");
  ctx.lineWidth = 1;
  for (let x = 0; x < width; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let y = 0; y < height; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }
}

function drawSolidPath(ctx, frames, bounds, color, lineWidth) {
  if (frames.length < 2) {
    return;
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.beginPath();
  frames.forEach((frame, index) => {
    const point = mapPoint(frame.position, bounds, ctx.canvas);
    if (index === 0 || isRouteDiscontinuity(frames[index - 1], frame)) {
      ctx.moveTo(point.x, point.y);
    } else {
      ctx.lineTo(point.x, point.y);
    }
  });
  ctx.stroke();
}

function drawMetricPath(ctx, frames, bounds, metric) {
  if (frames.length < 2) {
    return;
  }

  if (metric === "line") {
    drawSolidPath(ctx, frames, bounds, themeColor("--accent-strong", "#22d3ee"), 3);
    return;
  }

  const range = metricRange(frames, metric);
  ctx.lineWidth = 3;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  for (let index = 1; index < frames.length; index += 1) {
    const previous = frames[index - 1];
    const current = frames[index];
    if (isRouteDiscontinuity(previous, current)) continue;
    const start = mapPoint(previous.position, bounds, ctx.canvas);
    const end = mapPoint(current.position, bounds, ctx.canvas);
    ctx.strokeStyle = metricSegmentColor(metric, metricValue(current, metric), range);
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(end.x, end.y);
    ctx.stroke();
  }
}

function drawRouteEndpoints(ctx, frames, bounds) {
  if (!frames.length) {
    return;
  }

  const first = frames.find((frame) => hasPosition(frame.position));
  const last = [...frames].reverse().find((frame) => hasPosition(frame.position));
  if (!first || !last) {
    return;
  }

  const start = mapPoint(first.position, bounds, ctx.canvas);
  const end = mapPoint(last.position, bounds, ctx.canvas);
  ctx.fillStyle = themeColor("--ok", "#7bd88f");
  ctx.beginPath();
  ctx.arc(start.x, start.y, 4, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = themeColor("--canvas-label", "rgba(226, 232, 240, 0.76)");
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(end.x, end.y, 4.5, 0, Math.PI * 2);
  ctx.stroke();
}

function metricRange(frames, metric) {
  if (metric === "throttle" || metric === "brake") {
    return { min: 0, max: 100 };
  }

  const values = frames.map((frame) => metricValue(frame, metric)).filter((value) => typeof value === "number");
  if (!values.length) {
    return { min: 0, max: 1 };
  }

  const min = Math.min(...values);
  const max = Math.max(...values);
  return min === max ? { min, max: min + 1 } : { min, max };
}

function metricValue(frame, metric) {
  if (metric === "speed") {
    return numberOrNull(frame.motion?.speedKph);
  }
  if (metric === "throttle") {
    return numberOrNull(frame.inputs?.throttlePct);
  }
  if (metric === "brake") {
    return numberOrNull(frame.inputs?.brakePct);
  }
  return null;
}

function metricSegmentColor(metric, value, range) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return themeColor("--accent-strong", "#22d3ee");
  }

  const ratio = clamp((value - range.min) / Math.max(1, range.max - range.min), 0, 1);
  if (metric === "brake") {
    return mixRgb([49, 86, 92], [249, 112, 102], ratio, 0.96);
  }
  if (metric === "throttle") {
    return mixRgb([49, 86, 92], [123, 216, 143], ratio, 0.96);
  }
  return mixRgb([242, 162, 58], [85, 200, 192], ratio, 0.96);
}

function drawCarMarker(ctx, frame, bounds) {
  const point = mapPoint(frame.position, bounds, ctx.canvas);
  ctx.fillStyle = themeColor("--ok", "#22c55e");
  ctx.strokeStyle = themeColor("--canvas-marker-stroke", "#07111f");
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(point.x, point.y, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  if (typeof frame.orientation.yaw === "number") {
    const length = 18;
    const angle = frame.orientation.yaw;
    ctx.strokeStyle = themeColor("--ok", "#22c55e");
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(point.x, point.y);
    ctx.lineTo(point.x + Math.sin(angle) * length, point.y - Math.cos(angle) * length);
    ctx.stroke();
  }
}

function drawMapFocusMarkers(ctx, bounds) {
  const indexes = [
    [state.mapView.startFrame, state.mapView.mode === "event" ? "事" : "進", "--warning"],
    [state.mapView.apexFrame, state.mapView.mode === "event" ? "點" : "彎", "--danger"],
    [state.mapView.endFrame, "出", "--ok"]
  ];
  const used = new Set();
  ctx.font = "800 10px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const [frameIndex, label, colorToken] of indexes) {
    if (!Number.isInteger(frameIndex) || used.has(frameIndex)) continue;
    used.add(frameIndex);
    const frame = state.replay?.frames?.[frameIndex];
    if (!hasPosition(frame?.position)) continue;
    const point = mapPoint(frame.position, bounds, ctx.canvas);
    ctx.fillStyle = themeColor(colorToken, "#f2a23a");
    ctx.strokeStyle = themeColor("--canvas-marker-stroke", "#07111f");
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(point.x, point.y, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = themeColor("--active-text", "#07111f");
    ctx.fillText(label, point.x, point.y + 0.5);
  }
}

function mapPoint(position, bounds, canvas) {
  const padding = 34;
  const width = Math.max(1, canvas.clientWidth - padding * 2);
  const height = Math.max(1, canvas.clientHeight - padding * 2);
  const rangeX = Math.max(1, bounds.maxX - bounds.minX);
  const rangeZ = Math.max(1, bounds.maxZ - bounds.minZ);
  const scale = Math.min(width / rangeX, height / rangeZ);
  const routeWidth = rangeX * scale;
  const routeHeight = rangeZ * scale;
  const offsetX = (canvas.clientWidth - routeWidth) / 2;
  const offsetY = (canvas.clientHeight - routeHeight) / 2;
  return {
    x: offsetX + (position.x - bounds.minX) * scale,
    y: offsetY + (rangeZ - (position.z - bounds.minZ)) * scale
  };
}

function routeBounds(frames) {
  const xs = frames.map((frame) => frame.position.x);
  const zs = frames.map((frame) => frame.position.z);
  return {
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    minZ: Math.min(...zs),
    maxZ: Math.max(...zs)
  };
}

function safeRouteBounds(frames) {
  const validFrames = (frames ?? []).filter((frame) => hasPosition(frame?.position));
  if (!validFrames.length) return null;
  const segments = [];
  let current = [];
  for (const frame of validFrames) {
    if (current.length && isRouteDiscontinuity(current.at(-1), frame)) {
      if (current.length) segments.push(current);
      current = [];
    }
    current.push(frame);
  }
  if (current.length) segments.push(current);
  const longest = Math.max(...segments.map((segment) => segment.length));
  const minimumLength = Math.max(3, Math.floor(longest * 0.015));
  const accepted = segments.filter((segment) => segment.length >= minimumLength).flat();
  return routeBounds(accepted.length ? accepted : segments.sort((a, b) => b.length - a.length)[0]);
}

function paddedRouteBounds(bounds, paddingRatio = 0.2, minimumSpan = 32) {
  if (!bounds) return null;
  const centerX = (bounds.minX + bounds.maxX) / 2;
  const centerZ = (bounds.minZ + bounds.maxZ) / 2;
  const spanX = Math.max(minimumSpan, bounds.maxX - bounds.minX);
  const spanZ = Math.max(minimumSpan, bounds.maxZ - bounds.minZ);
  const paddedX = spanX * (1 + paddingRatio * 2);
  const paddedZ = spanZ * (1 + paddingRatio * 2);
  return {
    minX: centerX - paddedX / 2,
    maxX: centerX + paddedX / 2,
    minZ: centerZ - paddedZ / 2,
    maxZ: centerZ + paddedZ / 2
  };
}

function isRouteDiscontinuity(previous, current) {
  if (!hasPosition(previous?.position) || !hasPosition(current?.position)) return true;
  const distance = Math.hypot(
    current.position.x - previous.position.x,
    current.position.z - previous.position.z
  );
  const elapsedMs = (current.elapsedMs ?? 0) - (previous.elapsedMs ?? 0);
  if (elapsedMs > 3500) return true;
  if (elapsedMs <= 0) return distance > 500;
  const seconds = elapsedMs / 1000;
  const reportedMps = Math.max(previous.motion?.speedKph ?? 0, current.motion?.speedKph ?? 0) / 3.6;
  const maximumPlausibleMps = Math.max(120, reportedMps * 2.5 + 35);
  return distance / seconds > maximumPlausibleMps;
}

function renderQuality(quality) {
  if (!quality) {
    elements.qualityConfidenceValue.textContent = "等待賽事";
    elements.qualityMovingValue.textContent = "-";
    elements.qualityRateValue.textContent = "-";
    elements.qualityEventsValue.textContent = "-";
    return;
  }
  const confidenceLabels = { high: "高", medium: "中", low: "低" };
  elements.qualityConfidenceValue.textContent =
    quality.analysisStatus === "ready" ? `可信度 ${confidenceLabels[quality.confidence] ?? "低"}` : "資料不足";
  elements.qualityMovingValue.textContent = `${formatDuration(quality.movingDurationMs ?? 0)} · ${formatNumber((quality.movingRatio ?? 0) * 100, 0)}%`;
  elements.qualityConfidenceValue.title = quality.reasons?.join("；") || "資料覆蓋與事件數符合判讀門檻";
  elements.qualityRateValue.textContent = `${formatNumber(quality.sampleRateHz, 1)} Hz`;
  elements.qualityEventsValue.textContent = String(quality.eligibleEventSamples ?? 0);
}

function renderFindings(findings) {
  state.findings = findings;
  elements.findingsList.replaceChildren();

  if (!findings.length) {
    const item = document.createElement("li");
    item.textContent = "尚未觸發明顯判讀項目；資料不足時不會產生調校結論。";
    elements.findingsList.append(item);
    rebuildMapFocusOptions();
    renderEventMarkers();
    return;
  }

  for (const [findingIndex, finding] of findings.entries()) {
    const item = document.createElement("li");
    item.classList.toggle("is-high-confidence", finding.confidence === "high");
    item.classList.toggle("is-low-confidence", finding.confidence === "low");
    const header = document.createElement("div");
    header.className = "finding-header";
    const title = document.createElement("strong");
    title.textContent = finding.title;
    const confidence = document.createElement("span");
    confidence.className = `finding-confidence is-${finding.confidence ?? "low"}`;
    confidence.textContent = `${{ high: "高", medium: "中", low: "低" }[finding.confidence] ?? "低"}信心 · ${finding.confidenceScore ?? "-"}分`;
    confidence.title = finding.confidenceReasons?.join("；") ?? "";
    header.append(title, confidence);
    item.append(header);

    appendFindingBlock(item, "觀察", finding.observation ?? finding.detail ?? "未提供");
    appendFindingBlock(
      item,
      "證據",
      finding.evidenceSummary ??
        `${finding.eventCount ?? 0} 個事件、${finding.sampleCount ?? 0}/${finding.eligibleSampleCount ?? 0} 筆有效樣本`
    );
    appendFindingBlock(
      item,
      "可能原因",
      finding.possibleCauses?.length ? finding.possibleCauses.join("、") : finding.suggestedArea ?? "需要人工確認"
    );
    const recommendation = finding.recommendation;
    if (recommendation?.status === "ready" && recommendation.changes?.length) {
      const changes = recommendation.changes
        .map((change) => `${change.label} ${change.current}${change.unit ? ` ${change.unit}` : ""} → ${change.suggested}${change.unit ? ` ${change.unit}` : ""}`)
        .join("；");
      appendFindingBlock(item, "建議", `${changes}。${recommendation.rationale}`, "is-recommendation");
    } else {
      appendFindingBlock(
        item,
        "建議",
        recommendation?.rationale ?? "目前只保留觀察，不產生數值修改。",
        "is-withheld"
      );
    }
    const firstEvidence = finding.evidence?.[0];
    const actions = document.createElement("div");
    actions.className = "finding-actions";
    if (Number.isFinite(firstEvidence?.startSourceIndex)) {
      const jumpButton = document.createElement("button");
      jumpButton.type = "button";
      jumpButton.className = "finding-jump-button";
      jumpButton.textContent = `查看 ${finding.eventCount ?? finding.evidence.length} 個事件`;
      jumpButton.addEventListener("click", () => {
        const startFrame = closestFrameIndexForSource(firstEvidence.startSourceIndex);
        const endFrame = Number.isFinite(firstEvidence.endSourceIndex)
          ? closestFrameIndexForSource(firstEvidence.endSourceIndex)
          : startFrame;
        jumpToEvidenceEvent({
          id: `event-${findingIndex}-0`,
          finding,
          evidence: firstEvidence,
          startFrame,
          endFrame: Math.max(startFrame, endFrame)
        });
      });
      actions.append(jumpButton);
    }
    const addDirectionButton = document.createElement("button");
    addDirectionButton.type = "button";
    addDirectionButton.className = "finding-jump-button";
    addDirectionButton.textContent = "加入修改方向";
    addDirectionButton.disabled = !state.loadedSessionId;
    addDirectionButton.addEventListener("click", () => appendFindingToModificationDirection(finding));
    actions.append(addDirectionButton);
    item.append(actions);
    elements.findingsList.append(item);
  }
  rebuildMapFocusOptions();
  renderEventMarkers();
}

function appendFindingBlock(item, label, value, className = "") {
  const block = document.createElement("div");
  block.className = `finding-block ${className}`.trim();
  const heading = document.createElement("span");
  const content = document.createElement("p");
  heading.textContent = label;
  content.textContent = value;
  block.append(heading, content);
  item.append(block);
}

function appendFindingToModificationDirection(finding) {
  const changeText = finding.recommendation?.status === "ready"
    ? finding.recommendation.changes
      .map((change) => `${change.label} ${change.current}${change.unit ?? ""} → ${change.suggested}${change.unit ?? ""}`)
      .join("；")
    : `優先檢查 ${finding.suggestedArea}`;
  const line = `${finding.title}：${changeText}`;
  const current = elements.modificationDirectionInput.value.trim();
  if (!current.includes(line)) {
    elements.modificationDirectionInput.value = current ? `${current}\n${line}` : line;
  }
  elements.modificationDirectionInput.focus();
}

function renderChannelAvailability(channels = {}) {
  const available = [
    channels.position ? "路線" : null,
    channels.elevation ? "高度" : null,
    channels.lapTiming ? "單圈時間" : null,
    channels.racePosition ? "名次" : null,
    channels.carInfo ? "車輛等級 / PI" : null,
    channels.power ? "馬力" : null,
    channels.torque ? "扭力" : null,
    channels.boost ? "增壓" : null,
    channels.fuel ? "燃油" : null,
    channels.inputs ? "操作輸入" : null,
    channels.tireSurfaceTemp ? "胎面溫度" : null,
    channels.wheelRotation ? "輪速" : null,
    channels.wheelSurface ? "路肩 / 積水 / 路面震動" : null,
    channels.suspensionTravel ? "懸吊行程" : null,
    channels.wheelSlip ? "輪胎滑移" : null
  ].filter(Boolean);

  const availableText = available.length ? available.join("、") : "基礎速度與操作通道";
  elements.channelAvailability.textContent = `可用資料：${availableText}。FH6 Data Out 未提供胎壓與內側 / 中央 / 外側胎溫，已從介面移除。`;
}

function sampleToFrame(sample) {
  const wheels = {};
  for (const key of ["frontLeft", "frontRight", "rearLeft", "rearRight"]) {
    const wheel = sample.wheels?.[key] ?? {};
    wheels[key] = {
      tireTempC: wheel.tireTempC ?? null,
      combinedSlip: wheel.combinedSlip ?? null,
      slipRatio: wheel.slipRatio ?? null,
      slipAngle: wheel.slipAngle ?? null,
      rotationSpeed: wheel.rotationSpeed ?? null,
      onRumbleStrip: typeof wheel.onRumbleStrip === "boolean" ? wheel.onRumbleStrip : null,
      puddleDepth: wheel.puddleDepth ?? null,
      surfaceRumble: wheel.surfaceRumble ?? null,
      suspensionTravelMeters: wheel.suspensionTravelMeters ?? null,
      suspensionTravelNormalized: wheel.suspensionTravelNormalized ?? null
    };
  }

  return {
    car: sample.car ?? null,
    sourceIndex: sample.timestampMs ?? 0,
    elapsedMs: 0,
    lapNumber: sample.dash?.lapNumber ?? null,
    racePosition: sample.dash?.racePosition ?? null,
    lapTimeSeconds: sample.dash?.currentLapSeconds ?? null,
    bestLapSeconds: sample.dash?.bestLapSeconds ?? null,
    lastLapSeconds: sample.dash?.lastLapSeconds ?? null,
    raceTimeSeconds: sample.dash?.currentRaceTimeSeconds ?? null,
    distanceM: sample.dash?.distanceTraveledM ?? null,
    position: sample.motion?.position ?? { x: null, y: null, z: null },
    orientation: sample.motion?.orientation ?? { yaw: null, pitch: null, roll: null },
    motion: {
      speedKph: sample.motion?.speedKph ?? null,
      accelerationG: sample.motion?.accelerationG ?? null,
      velocity: sample.motion?.velocity ?? null,
      angularVelocity: sample.motion?.angularVelocity ?? null
    },
    engine: {
      rpm: sample.engine?.rpm ?? null,
      rpmPct: sample.engine?.rpmPct ?? null,
      powerHp: wattsToHp(sample.dash?.powerW),
      torqueNm: sample.dash?.torqueNm ?? null,
      boost: sample.dash?.boost ?? null,
      fuel: sample.dash?.fuel ?? null
    },
    inputs: {
      throttlePct: sample.inputs?.throttlePct ?? null,
      brakePct: sample.inputs?.brakePct ?? null,
      clutchPct: sample.inputs?.clutchPct ?? null,
      handbrakePct: sample.inputs?.handbrakePct ?? null,
      steerPct: sample.inputs?.steerPct ?? null,
      gear: sample.inputs?.gear ?? null,
      normalizedDrivingLine: sample.inputs?.normalizedDrivingLine ?? null,
      normalizedAIBrakeDifference: sample.inputs?.normalizedAIBrakeDifference ?? null
    },
    wheels
  };
}

function emptyFrame() {
  return sampleToFrame({ wheels: {}, motion: {}, engine: {}, inputs: {}, dash: {} });
}

function hasPosition(position) {
  return (
    typeof position?.x === "number" &&
    Number.isFinite(position.x) &&
    typeof position?.z === "number" &&
    Number.isFinite(position.z)
  );
}

function hasElevation(position) {
  return typeof position?.y === "number" && Number.isFinite(position.y);
}

function numberOrNull(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function themeColor(name, fallback) {
  return getComputedStyle(document.body).getPropertyValue(name).trim() || fallback;
}

function mixRgb(from, to, ratio, alpha = 1) {
  const red = Math.round(from[0] + (to[0] - from[0]) * ratio);
  const green = Math.round(from[1] + (to[1] - from[1]) * ratio);
  const blue = Math.round(from[2] + (to[2] - from[2]) * ratio);
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

function setText(node, value) {
  node.textContent = value;
}

function formatNumber(value, digits) {
  return typeof value === "number" && Number.isFinite(value) ? normalizeZero(value).toFixed(digits) : "-";
}

function formatOptional(value, digits) {
  return typeof value === "number" && Number.isFinite(value) ? normalizeZero(value).toFixed(digits) : "-";
}

function formatBoost(value) {
  return typeof value === "number" && Number.isFinite(value) ? `${formatNumber(value, 2)} psi` : "-";
}

function formatFuel(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "-";
  }
  const percentage = value <= 1.5 ? value * 100 : value;
  return `${formatNumber(percentage, 0)}%`;
}

function formatWheelStatus(wheels) {
  const values = Object.values(wheels ?? {})
    .map((wheel) => wheel?.combinedSlip)
    .filter((value) => typeof value === "number" && Number.isFinite(value));
  if (!values.length) {
    return "等待資料";
  }
  const maximum = Math.max(...values.map((value) => Math.abs(value)));
  return maximum > 1.15 ? "滑移過高" : maximum > 0.75 ? "接近極限" : "正常";
}

function normalizeZero(value) {
  return Math.abs(value) < 0.0000001 ? 0 : value;
}

function formatWheelValue(value, unit, digits, type) {
  if (type === "boolean") {
    if (typeof value !== "boolean") {
      return "-";
    }
    return value ? "是" : "否";
  }
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "-";
  }
  return `${value.toFixed(digits)}${unit ? ` ${unit}` : ""}`;
}

function formatSeconds(value) {
  return typeof value === "number" && Number.isFinite(value) ? formatDuration(value * 1000) : "-";
}

function formatDistance(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "-";
  }
  return value >= 1000 ? `${(value / 1000).toFixed(2)} km` : `${value.toFixed(0)} m`;
}

function formatSignedInteger(value) {
  return typeof value === "number" && Number.isFinite(value) ? signedNumber(value, 0) : "-";
}

function formatLapRace(frame) {
  const lap = typeof frame.lapNumber === "number" ? `第 ${frame.lapNumber} 圈` : "圈數 -";
  const position = typeof frame.racePosition === "number" ? `第 ${frame.racePosition} 名` : "名次 -";
  return `${lap} / ${position}`;
}

function formatCarClassAndPi(car) {
  if (!car) {
    return "-";
  }
  const carClass = formatCarClass(car.class);
  const pi = typeof car.performanceIndex === "number" ? car.performanceIndex : "-";
  return `${carClass} / PI ${pi}`;
}

function formatCarClass(value) {
  const labels = ["D", "C", "B", "A", "S1", "S2", "X"];
  return typeof value === "number" && labels[value] ? labels[value] : "-";
}

function formatDrivetrainAndCylinders(car) {
  if (!car) {
    return "-";
  }
  const drivetrains = ["FWD", "RWD", "AWD"];
  const drivetrain = typeof car.drivetrainType === "number" ? drivetrains[car.drivetrainType] ?? String(car.drivetrainType) : "-";
  const cylinders = typeof car.numCylinders === "number" ? `${car.numCylinders} 缸` : "-";
  return `${drivetrain} / ${cylinders}`;
}

function formatVector(vector, digits) {
  if (!vector) {
    return "-";
  }
  const values = [vector.x, vector.y, vector.z];
  if (values.some((value) => typeof value !== "number" || !Number.isFinite(value))) {
    return "-";
  }
  return values.map((value) => value.toFixed(digits)).join(" / ");
}

function formatClock(value) {
  if (!value) {
    return "-";
  }
  return new Date(value).toLocaleTimeString();
}

function formatDateTime(value) {
  if (!value) {
    return "-";
  }
  return new Date(value).toLocaleString();
}

function formatDuration(milliseconds) {
  if (typeof milliseconds !== "number" || !Number.isFinite(milliseconds)) {
    return "0:00.000";
  }
  const totalMs = Math.max(0, Math.floor(milliseconds));
  const minutes = Math.floor(totalMs / 60000);
  const seconds = Math.floor((totalMs % 60000) / 1000);
  const ms = totalMs % 1000;
  return `${minutes}:${String(seconds).padStart(2, "0")}.${String(ms).padStart(3, "0")}`;
}

function formatLapTime(seconds) {
  return typeof seconds === "number" && Number.isFinite(seconds) ? `單圈時間 ${formatDuration(seconds * 1000)}` : "";
}

function formatBytes(value) {
  const bytes = Number(value);
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 MB";
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
  return `${Math.max(0.1, bytes / 1024 ** 2).toFixed(1)} MB`;
}

function formatQualityLabel(quality) {
  if (!quality) return "尚無品質資料";
  const labels = { high: "高", medium: "中", low: "低" };
  const status = quality.analysisStatus === "ready" ? "可判讀" : "資料不足";
  return `${status} · ${labels[quality.confidence] ?? "低"} ${quality.confidenceScore ?? 0}`;
}

function formatSessionDuration(session) {
  const start = Date.parse(session.startedAt ?? "");
  const end = Date.parse(session.endedAt ?? "");
  if (!Number.isFinite(start) || !Number.isFinite(end)) return "進行中";
  return formatDuration(Math.max(0, end - start));
}

function shortRevisionId(value) {
  const text = String(value ?? "");
  return text.length > 18 ? `${text.slice(0, 8)}…${text.slice(-6)}` : text;
}

function formatLapLabel(lap) {
  if (typeof lap?.lapNumber === "number") {
    return `第 ${lap.lapNumber} 圈`;
  }
  if (lap?.label === "Session") {
    return "全場";
  }
  const detected = String(lap?.label ?? "").match(/^Lap (\d+)$/);
  return detected ? `第 ${detected[1]} 圈` : lap?.label ?? "全場";
}

function formatLapDuration(lap) {
  return typeof lap.durationSeconds === "number" ? `(${formatDuration(lap.durationSeconds * 1000)})` : "";
}

function formatSlope(slope) {
  if (!slope || typeof slope.percent !== "number" || !Number.isFinite(slope.percent)) {
    return "坡度不可用";
  }

  const grade = slope.percent;
  const deltaText = typeof slope.deltaM === "number" ? `${signedNumber(slope.deltaM, 1)} m` : "-";
  const distanceText = typeof slope.distanceM === "number" ? `${slope.distanceM.toFixed(0)} m` : "-";

  if (Math.abs(grade) < 0.35) {
    return `平路 ${signedNumber(grade, 1)}% (${deltaText} / ${distanceText})`;
  }

  return `${grade > 0 ? "上坡" : "下坡"} ${signedNumber(grade, 1)}% (${deltaText} / ${distanceText})`;
}

function signedNumber(value, digits) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "-";
  }
  return `${value > 0 ? "+" : ""}${value.toFixed(digits)}`;
}

function formatDegrees(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "-";
  }
  return `${((value * 180) / Math.PI).toFixed(1)} 度`;
}

function wattsToHp(value) {
  return typeof value === "number" && Number.isFinite(value) ? value / 745.699872 : null;
}

function log(message, isError = false) {
  elements.messageLog.textContent = message;
  elements.messageLog.style.color = isError ? "var(--danger)" : "var(--muted)";
  if (isError) {
    elements.appAlertMessage.textContent = message;
    elements.appAlert.classList.remove("is-hidden");
  }
}

async function saveSessionReview() {
  const sessionId = state.loadedSessionId ?? state.currentSessionId;
  if (!sessionId) return;
  try {
    const session = await api.updateSessionReview(sessionId, {
      trackName: elements.trackNameInput.value,
      testPurpose: elements.testPurposeInput.value,
      notes: elements.sessionNotesInput.value,
      modificationDirection: elements.modificationDirectionInput.value
    });
    updateSession(session);
    await refreshSessions();
    log("測試資訊與後續修改方向已儲存。");
  } catch (error) {
    log(error.message, true);
  }
}

async function toggleLoadedSessionArchive() {
  const sessionId = state.loadedSessionId ?? state.currentSessionId;
  if (!sessionId) return;
  const current = state.sessions.find((session) => session.id === sessionId);
  try {
    const session = await api.setSessionArchived(sessionId, !current?.metadata?.archived);
    updateSession(session);
    await refreshSessions();
    log(session.metadata?.archived ? "賽事已封存。" : "賽事已取消封存。");
  } catch (error) {
    log(error.message, true);
  }
}

async function optimizeLoadedSession() {
  const sessionId = state.loadedSessionId ?? state.currentSessionId;
  if (!sessionId) return;
  elements.optimizeSessionButton.disabled = true;
  elements.optimizeSessionButton.textContent = "正在壓縮";
  log("正在重新分析並壓縮賽事，較大的舊紀錄可能需要一些時間。");
  try {
    const session = await api.optimizeSessionStorage(sessionId);
    updateSession(session);
    state.findings = session.summary?.findings ?? [];
    setReplay(session.summary?.replay ?? null);
    renderFindings(state.findings);
    renderQuality(session.summary?.quality ?? null);
    await refreshSessions();
    renderSessionContext(session);
    log("賽事已完成無損壓縮與新版分析。");
  } catch (error) {
    elements.optimizeSessionButton.disabled = false;
    elements.optimizeSessionButton.textContent = "壓縮舊紀錄";
    log(error.message, true);
  }
}

async function deleteLoadedSession() {
  const sessionId = state.loadedSessionId ?? state.currentSessionId;
  if (!sessionId) return;
  const displayName = elements.reviewNameInput.value || sessionId;
  if (!window.confirm(`確定要將「${displayName}」移到系統回收筒嗎？`)) return;
  try {
    await api.deleteSession(sessionId);
    clearLoadedSession();
    await refreshSessions();
    log("賽事已移到系統回收筒，可由回收筒復原。");
  } catch (error) {
    log(error.message, true);
  }
}

function clearLoadedSession() {
  stopReplayPlayback();
  state.loadedSessionId = null;
  state.loadedSession = null;
  state.currentSessionId = null;
  state.currentSessionDirectory = null;
  state.replay = null;
  state.findings = [];
  elements.loadedSessionMeta.textContent = "尚未載入賽事。";
  elements.folderValue.textContent = "-";
  elements.reviewNameInput.value = "";
  elements.contextObservedVehicleValue.textContent = "-";
  elements.contextVehicleMatchValue.textContent = "未連結";
  elements.openFolderButton.disabled = true;
  renderTuningContext(null);
  setSessionEditorEnabled(false);
  renderFindings([]);
  renderQuality(null);
  renderReplayEmpty();
  renderSessionProfileOptions();
}

function filteredSessions() {
  return state.sessions.filter((session) => {
    const archived = Boolean(session.metadata?.archived);
    if (state.visibilityFilter === "active" && archived) return false;
    if (state.visibilityFilter === "archived" && !archived) return false;
    if (!state.sessionSearch) return true;
    const snapshot = session.metadata?.tuningContext?.snapshot;
    const review = session.metadata?.review ?? {};
    const searchable = [
      session.id,
      session.metadata?.name,
      snapshot?.vehicle?.vehicleName,
      review.trackName,
      review.testPurpose,
      review.notes,
      review.modificationDirection
    ].filter(Boolean).join(" ").toLowerCase();
    return searchable.includes(state.sessionSearch);
  });
}
