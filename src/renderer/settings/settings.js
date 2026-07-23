"use strict";

const desktopApi = window.fh6Desktop;
const elements = {
  scaleInput: document.querySelector("#scaleInput"),
  scaleOutput: document.querySelector("#scaleOutput"),
  saveStatus: document.querySelector("#saveStatus"),
  resetLayoutsButton: document.querySelector("#resetLayoutsButton")
};

let settings = {
  scale: 0.9,
  density: "compact",
  helpMode: "hover",
  widgetLayouts: {
    live: { order: [], hidden: [], sizes: {}, dimensions: {}, fields: {} },
    review: { order: [], hidden: [], sizes: {}, dimensions: {}, fields: {} }
  }
};
let saveTimer = null;

desktopApi.onThemeChange?.(applyTheme);
desktopApi.onUiSettingsChange?.(applySettings);

Promise.all([desktopApi.getTheme(), desktopApi.getUiSettings()])
  .then(([theme, uiSettings]) => {
    applyTheme(theme);
    applySettings(uiSettings);
  })
  .catch(() => {
    elements.saveStatus.textContent = "讀取失敗";
  });

elements.scaleInput.addEventListener("input", () => {
  elements.scaleOutput.textContent = `${elements.scaleInput.value}%`;
  scheduleSave();
});

for (const input of document.querySelectorAll('input[name="density"], input[name="helpMode"]')) {
  input.addEventListener("change", scheduleSave);
}

elements.resetLayoutsButton.addEventListener("click", async () => {
  settings.widgetLayouts = {
    live: { order: [], hidden: [], sizes: {}, dimensions: {}, fields: {} },
    review: { order: [], hidden: [], sizes: {}, dimensions: {}, fields: {} }
  };
  await saveSettings();
  elements.resetLayoutsButton.textContent = "已重設";
  window.setTimeout(() => {
    elements.resetLayoutsButton.textContent = "重設兩個工作區版面";
  }, 1200);
});

function applyTheme(theme) {
  document.body.dataset.theme = theme === "light" ? "light" : "dark";
}

function applySettings(nextSettings) {
  settings = {
    ...settings,
    ...(nextSettings ?? {}),
    widgetLayouts: nextSettings?.widgetLayouts ?? settings.widgetLayouts
  };
  elements.scaleInput.value = String(Math.round(settings.scale * 100));
  elements.scaleOutput.textContent = `${elements.scaleInput.value}%`;
  const densityInput = document.querySelector(`input[name="density"][value="${settings.density}"]`);
  const helpInput = document.querySelector(`input[name="helpMode"][value="${settings.helpMode}"]`);
  if (densityInput) densityInput.checked = true;
  if (helpInput) helpInput.checked = true;
}

function scheduleSave() {
  elements.saveStatus.textContent = "儲存中";
  elements.saveStatus.classList.add("is-saving");
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(saveSettings, 180);
}

async function saveSettings() {
  window.clearTimeout(saveTimer);
  settings = await desktopApi.setUiSettings({
    ...settings,
    scale: Number(elements.scaleInput.value) / 100,
    density: document.querySelector('input[name="density"]:checked')?.value ?? "compact",
    helpMode: document.querySelector('input[name="helpMode"]:checked')?.value ?? "hover"
  });
  elements.saveStatus.textContent = "已同步";
  elements.saveStatus.classList.remove("is-saving");
}
