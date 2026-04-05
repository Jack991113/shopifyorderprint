const els = {
  phaseBadge: document.querySelector("#phaseBadge"),
  storeDomain: document.querySelector("#storeDomain"),
  printerName: document.querySelector("#printerName"),
  tokenSource: document.querySelector("#tokenSource"),
  pollInterval: document.querySelector("#pollInterval"),
  printFontSize: document.querySelector("#printFontSize"),
  printLineSpacing: document.querySelector("#printLineSpacing"),
  printLetterSpacing: document.querySelector("#printLetterSpacing"),
  printFieldGap: document.querySelector("#printFieldGap"),
  printTemplate: document.querySelector("#printTemplate"),
  printAlignment: document.querySelector("#printAlignment"),
  lastSuccessAt: document.querySelector("#lastSuccessAt"),
  pollCount: document.querySelector("#pollCount"),
  detectedCount: document.querySelector("#detectedCount"),
  printedCount: document.querySelector("#printedCount"),
  lastAction: document.querySelector("#lastAction"),
  lastPollAt: document.querySelector("#lastPollAt"),
  lastError: document.querySelector("#lastError"),
  lastPrintJobPath: document.querySelector("#lastPrintJobPath"),
  labelSize: document.querySelector("#labelSize"),
  ordersList: document.querySelector("#ordersList"),
  printsList: document.querySelector("#printsList"),
  printerList: document.querySelector("#printerList"),
  actionMessage: document.querySelector("#actionMessage"),
  configMessage: document.querySelector("#configMessage"),
  configForm: document.querySelector("#configForm"),
  configStoreDomain: document.querySelector("#configStoreDomain"),
  configStoreDisplayName: document.querySelector("#configStoreDisplayName"),
  configPrinterName: document.querySelector("#configPrinterName"),
  configLabelSize: document.querySelector("#configLabelSize"),
  configPrintFontSize: document.querySelector("#configPrintFontSize"),
  configPrintLineSpacing: document.querySelector("#configPrintLineSpacing"),
  configPrintLetterSpacing: document.querySelector("#configPrintLetterSpacing"),
  configPrintFieldGap: document.querySelector("#configPrintFieldGap"),
  configPrintTemplate: document.querySelector("#configPrintTemplate"),
  configPrintAlignment: document.querySelector("#configPrintAlignment"),
  configAdminApiToken: document.querySelector("#configAdminApiToken"),
  configAppClientId: document.querySelector("#configAppClientId"),
  configAppClientSecret: document.querySelector("#configAppClientSecret"),
  configPollInterval: document.querySelector("#configPollInterval"),
  configApiVersion: document.querySelector("#configApiVersion"),
  configInitialSyncMode: document.querySelector("#configInitialSyncMode"),
  configDryRun: document.querySelector("#configDryRun"),
  configSavePrintJobs: document.querySelector("#configSavePrintJobs"),
  configIgnoreTestOrders: document.querySelector("#configIgnoreTestOrders"),
  printIncludeStoreName: document.querySelector("#printIncludeStoreName"),
  printIncludeOrderNumber: document.querySelector("#printIncludeOrderNumber"),
  printIncludeOrderTime: document.querySelector("#printIncludeOrderTime"),
  printIncludeAmount: document.querySelector("#printIncludeAmount"),
  printIncludePaymentMethod: document.querySelector("#printIncludePaymentMethod"),
  printIncludeProductInfo: document.querySelector("#printIncludeProductInfo"),
  printIncludeRecipientInfo: document.querySelector("#printIncludeRecipientInfo"),
  printIncludeCustomerNote: document.querySelector("#printIncludeCustomerNote"),
  printOrderStoreName: document.querySelector("#printOrderStoreName"),
  printOrderOrderNumber: document.querySelector("#printOrderOrderNumber"),
  printOrderOrderTime: document.querySelector("#printOrderOrderTime"),
  printOrderAmount: document.querySelector("#printOrderAmount"),
  printOrderPaymentMethod: document.querySelector("#printOrderPaymentMethod"),
  printOrderProductInfo: document.querySelector("#printOrderProductInfo"),
  printOrderRecipientInfo: document.querySelector("#printOrderRecipientInfo"),
  printOrderCustomerNote: document.querySelector("#printOrderCustomerNote")
};

const CONFIG_DRAFT_KEY = "shopify-order-printer-config-draft-v1";

const printFieldFontInputs = {
  storeName: document.querySelector("#printFontStoreName"),
  orderNumber: document.querySelector("#printFontOrderNumber"),
  orderTime: document.querySelector("#printFontOrderTime"),
  amount: document.querySelector("#printFontAmount"),
  paymentMethod: document.querySelector("#printFontPaymentMethod"),
  productInfo: document.querySelector("#printFontProductInfo"),
  recipientInfo: document.querySelector("#printFontRecipientInfo"),
  customerNote: document.querySelector("#printFontCustomerNote")
};

function formatTime(value) {
  if (!value) {
    return "-";
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleString("zh-CN", { hour12: false });
}

function setText(element, value) {
  if (element) {
    element.textContent = value;
  }
}

function loadRememberedConfig() {
  try {
    const raw = window.localStorage.getItem(CONFIG_DRAFT_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveRememberedConfig(config) {
  try {
    window.localStorage.setItem(CONFIG_DRAFT_KEY, JSON.stringify(config));
  } catch {
    // Ignore localStorage failures.
  }
}

function mergeConfigWithRemembered(config) {
  const remembered = loadRememberedConfig();
  if (!remembered) {
    return config;
  }

  return {
    ...config,
    ...remembered,
    storeDomain: remembered.storeDomain || config.storeDomain || "",
    storeDisplayName: remembered.storeDisplayName || config.storeDisplayName || "",
    printerName: remembered.printerName || config.printerName || "",
    adminApiToken: remembered.adminApiToken || config.adminApiToken || "",
    appClientId: remembered.appClientId || config.appClientId || "",
    appClientSecret: remembered.appClientSecret || config.appClientSecret || "",
    apiVersion: remembered.apiVersion || config.apiVersion || "2025-10",
    pollIntervalSeconds: remembered.pollIntervalSeconds || config.pollIntervalSeconds || 20,
    initialSyncMode: remembered.initialSyncMode || config.initialSyncMode || "skip-existing",
    dryRun:
      typeof remembered.dryRun === "boolean" ? remembered.dryRun : Boolean(config.dryRun),
    savePrintJobs:
      typeof remembered.savePrintJobs === "boolean"
        ? remembered.savePrintJobs
        : Boolean(config.savePrintJobs),
    ignoreTestOrders:
      typeof remembered.ignoreTestOrders === "boolean"
        ? remembered.ignoreTestOrders
        : Boolean(config.ignoreTestOrders),
    labelSize: remembered.labelSize || config.labelSize || "100x150mm",
    printFontSize: remembered.printFontSize || config.printFontSize || 12,
    printLineSpacing: remembered.printLineSpacing ?? config.printLineSpacing ?? 2,
    printLetterSpacing: remembered.printLetterSpacing ?? config.printLetterSpacing ?? 0,
    printFieldGap: remembered.printFieldGap ?? config.printFieldGap ?? 4,
    printTemplate: remembered.printTemplate || config.printTemplate || "classic",
    printAlignment: remembered.printAlignment || config.printAlignment || "left",
    printOptions: {
      ...(config.printOptions || {}),
      ...(remembered.printOptions || {})
    },
    printFieldFontSizes: {
      ...(config.printFieldFontSizes || {}),
      ...(remembered.printFieldFontSizes || {})
    },
    printFieldOrder: {
      ...(config.printFieldOrder || {}),
      ...(remembered.printFieldOrder || {})
    }
  };
}

function setPhaseBadge(phase) {
  if (!els.phaseBadge) {
    return;
  }

  els.phaseBadge.textContent = phase || "unknown";
  els.phaseBadge.className = `phase-badge is-${phase || "unknown"}`;
}

function setButtonsDisabled(disabled) {
  Array.from(document.querySelectorAll("button")).forEach((button) => {
    button.disabled = disabled;
  });
}

async function runAction(action, payload = {}) {
  setButtonsDisabled(true);
  setText(els.actionMessage, "执行中...");

  try {
    const response = await fetch("/api/action", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, payload })
    });
    const result = await response.json();
    if (!response.ok || !result.ok) {
      throw new Error(result.error || `Action failed: ${response.status}`);
    }

    if (result.snapshot) {
      render(result.snapshot);
    }

    if (action === "test-print") {
      setText(els.actionMessage, `测试打印已发送${result.filePath ? `：${result.filePath}` : ""}`);
    } else if (action === "reprint-order") {
      setText(els.actionMessage, `补充打印已发送${result.filePath ? `：${result.filePath}` : ""}`);
    } else {
      setText(els.actionMessage, "操作完成");
    }
  } catch (error) {
    setText(els.actionMessage, `操作失败：${error.message}`);
  } finally {
    setButtonsDisabled(false);
  }
}

function renderOrders(orders) {
  if (!orders?.length) {
    els.ordersList.innerHTML = '<p class="empty-state">当前还没有检测到订单。</p>';
    return;
  }

  els.ordersList.innerHTML = orders
    .map(
      (order) => `
        <article class="order-card">
          <div class="card-head">
            <div>
              <div class="card-title">${order.name}</div>
              <div class="subtle">${order.customer}</div>
            </div>
            <div class="tag-row">
              <span class="tag ${order.skipped ? "" : order.printed ? "ok" : "warn"}">
                ${order.skipped ? "已跳过" : order.printed ? "已打印" : "待打印"}
              </span>
              ${order.payment ? `<span class="tag">${order.payment}</span>` : ""}
              ${order.test ? '<span class="tag warn">测试单</span>' : ""}
            </div>
          </div>
          <div class="card-meta">
            <span class="tag">${order.total}</span>
            <span class="tag">${formatTime(order.createdAt)}</span>
          </div>
          <ul class="order-products">
            ${(order.productNames || []).map((name) => `<li>${name}</li>`).join("")}
          </ul>
          ${order.note ? `<p class="subtle">备注：${order.note}</p>` : ""}
          <button class="action-button" data-reprint-order="${order.id}">补充打印</button>
        </article>
      `
    )
    .join("");

  document.querySelectorAll("[data-reprint-order]").forEach((button) => {
    button.addEventListener("click", () =>
      runAction("reprint-order", { orderId: button.dataset.reprintOrder })
    );
  });
}

function renderPrints(prints) {
  if (!prints?.length) {
    els.printsList.innerHTML = '<p class="empty-state">还没有打印记录。</p>';
    return;
  }

  els.printsList.innerHTML = prints
    .slice()
    .reverse()
    .map(
      (item) => `
        <article class="print-card">
          <div class="card-head">
            <div>
              <div class="card-title">${item.name}</div>
              <div class="subtle">${item.customer}</div>
            </div>
            <span class="tag ok">${formatTime(item.printedAt)}</span>
          </div>
          <div class="card-meta">
            <span class="tag">${item.total}</span>
            <span class="tag">${formatTime(item.createdAt)}</span>
          </div>
          <ul class="print-products">
            ${(item.products || []).map((name) => `<li>${name}</li>`).join("")}
          </ul>
        </article>
      `
    )
    .join("");
}

function renderPrinterCards(printers, configuredName) {
  if (!printers?.length) {
    els.printerList.innerHTML = '<p class="empty-state">没有读取到打印机。</p>';
    return;
  }

  els.printerList.innerHTML = printers
    .map(
      (printer) => `
        <article class="printer-card">
          <strong>${printer.Name}</strong>
          <div class="card-meta">
            <span class="tag ${printer.Name === configuredName ? "ok" : ""}">
              ${printer.Name === configuredName ? "当前使用中" : "可选设备"}
            </span>
            <span class="tag">${printer.DriverName || "Unknown driver"}</span>
            <span class="tag">${printer.PortName || "Unknown port"}</span>
          </div>
        </article>
      `
    )
    .join("");
}

function renderPrinterOptions(printers, configuredName) {
  if (!els.configPrinterName) {
    return;
  }

  if (!printers?.length) {
    els.configPrinterName.innerHTML =
      '<option value="">未读取到打印机，请先点击“刷新打印机列表”</option>';
    return;
  }

  els.configPrinterName.innerHTML = [
    '<option value="">请选择打印机</option>',
    ...printers.map(
      (printer) =>
        `<option value="${printer.Name}" ${printer.Name === configuredName ? "selected" : ""}>${printer.Name}</option>`
    )
  ].join("");
}

function renderConfig(config, printers) {
  const effectiveConfig = mergeConfigWithRemembered(config);

  els.configStoreDomain.value = effectiveConfig.storeDomain || "";
  els.configStoreDisplayName.value = effectiveConfig.storeDisplayName || "";
  els.configAdminApiToken.value = effectiveConfig.adminApiToken || "";
  els.configAppClientId.value = effectiveConfig.appClientId || "";
  els.configAppClientSecret.value = effectiveConfig.appClientSecret || "";
  els.configPollInterval.value = effectiveConfig.pollIntervalSeconds || 20;
  els.configApiVersion.value = effectiveConfig.apiVersion || "2025-10";
  els.configInitialSyncMode.value = effectiveConfig.initialSyncMode || "skip-existing";
  els.configDryRun.checked = Boolean(effectiveConfig.dryRun);
  els.configSavePrintJobs.checked = Boolean(effectiveConfig.savePrintJobs);
  els.configIgnoreTestOrders.checked = Boolean(effectiveConfig.ignoreTestOrders);
  els.configLabelSize.value = effectiveConfig.labelSize || "100x150mm";
  els.configPrintFontSize.value = effectiveConfig.printFontSize || 12;
  els.configPrintLineSpacing.value = effectiveConfig.printLineSpacing ?? 2;
  els.configPrintLetterSpacing.value = effectiveConfig.printLetterSpacing ?? 0;
  els.configPrintFieldGap.value = effectiveConfig.printFieldGap ?? 4;
  els.configPrintTemplate.value = effectiveConfig.printTemplate || "classic";
  els.configPrintAlignment.value = effectiveConfig.printAlignment || "left";

  const printOptions = effectiveConfig.printOptions || {};
  els.printIncludeStoreName.checked = Boolean(printOptions.includeStoreName);
  els.printIncludeOrderNumber.checked = Boolean(printOptions.includeOrderNumber);
  els.printIncludeOrderTime.checked = Boolean(printOptions.includeOrderTime);
  els.printIncludeAmount.checked = Boolean(printOptions.includeAmount);
  els.printIncludePaymentMethod.checked = Boolean(printOptions.includePaymentMethod);
  els.printIncludeProductInfo.checked = Boolean(printOptions.includeProductInfo);
  els.printIncludeRecipientInfo.checked = Boolean(printOptions.includeRecipientInfo);
  els.printIncludeCustomerNote.checked = Boolean(printOptions.includeCustomerNote);

  const printFieldOrder = effectiveConfig.printFieldOrder || {};
  els.printOrderStoreName.value = printFieldOrder.storeName || 1;
  els.printOrderOrderNumber.value = printFieldOrder.orderNumber || 2;
  els.printOrderOrderTime.value = printFieldOrder.orderTime || 3;
  els.printOrderAmount.value = printFieldOrder.amount || 4;
  els.printOrderPaymentMethod.value = printFieldOrder.paymentMethod || 5;
  els.printOrderProductInfo.value = printFieldOrder.productInfo || 6;
  els.printOrderRecipientInfo.value = printFieldOrder.recipientInfo || 7;
  els.printOrderCustomerNote.value = printFieldOrder.customerNote || 8;

  const printFieldFontSizes = effectiveConfig.printFieldFontSizes || {};
  Object.entries(printFieldFontInputs).forEach(([key, input]) => {
    if (input) {
      input.value = printFieldFontSizes[key] || 12;
    }
  });

  renderPrinterOptions(printers, effectiveConfig.printerName || "");
  setText(els.labelSize, effectiveConfig.labelSize || "100x150mm");
}

function render(snapshot) {
  setPhaseBadge(snapshot.service.phase);
  setText(els.storeDomain, snapshot.connection.storeDomain || "-");
  setText(els.printerName, snapshot.connection.printerName || "-");
  setText(els.tokenSource, snapshot.connection.tokenSource || "-");
  setText(els.pollInterval, `${snapshot.connection.pollIntervalSeconds}s`);
  setText(els.printFontSize, String(snapshot.connection.printFontSize || "-"));
  setText(els.printLineSpacing, String(snapshot.connection.printLineSpacing ?? "-"));
  setText(els.printLetterSpacing, String(snapshot.connection.printLetterSpacing ?? "-"));
  setText(els.printFieldGap, String(snapshot.connection.printFieldGap ?? "-"));
  if (snapshot.connection.printTemplate === "table-ja-v2") {
    setText(els.printTemplate, "日文表格模板 V2");
  } else if (snapshot.connection.printTemplate === "table-ja") {
    setText(els.printTemplate, "日文表格模板");
  } else {
    setText(els.printTemplate, "默认格式");
  }
  setText(els.printAlignment, snapshot.connection.printAlignment || "-");
  setText(els.lastSuccessAt, formatTime(snapshot.service.lastSuccessAt));
  setText(els.pollCount, String(snapshot.service.stats.pollCount));
  setText(els.detectedCount, String(snapshot.service.stats.totalDetected));
  setText(els.printedCount, String(snapshot.service.stats.totalPrinted));
  setText(els.lastAction, snapshot.service.lastAction || "-");
  setText(els.lastPollAt, formatTime(snapshot.connection.lastPollAt));
  setText(els.lastError, snapshot.connection.lastError || "无");
  setText(els.lastPrintJobPath, snapshot.service.lastPrintJobPath || "暂无打印文件");
  setText(els.labelSize, snapshot.connection.labelSize || "100x150mm");

  renderOrders(snapshot.recentOrders);
  renderPrints(snapshot.recentPrints);
  renderPrinterCards(snapshot.printers, snapshot.connection.printerName);
  renderConfig(snapshot.editableConfig, snapshot.printers);
}

function collectConfigForm() {
  return {
    storeDomain: els.configStoreDomain.value.trim(),
    storeDisplayName: els.configStoreDisplayName.value.trim(),
    printerName: els.configPrinterName.value,
    adminApiToken: els.configAdminApiToken.value.trim(),
    appClientId: els.configAppClientId.value.trim(),
    appClientSecret: els.configAppClientSecret.value.trim(),
    pollIntervalSeconds: Number(els.configPollInterval.value || 20),
    apiVersion: els.configApiVersion.value.trim(),
    initialSyncMode: els.configInitialSyncMode.value,
    dryRun: els.configDryRun.checked,
    savePrintJobs: els.configSavePrintJobs.checked,
    ignoreTestOrders: els.configIgnoreTestOrders.checked,
    labelSize: els.configLabelSize.value,
    printFontSize: Number(els.configPrintFontSize.value || 12),
    printLineSpacing: Number(els.configPrintLineSpacing.value || 0),
    printLetterSpacing: Number(els.configPrintLetterSpacing.value || 0),
    printFieldGap: Number(els.configPrintFieldGap.value || 4),
    printTemplate: els.configPrintTemplate.value,
    printAlignment: els.configPrintAlignment.value,
    printFieldFontSizes: {
      storeName: Number(printFieldFontInputs.storeName?.value || 14),
      orderNumber: Number(printFieldFontInputs.orderNumber?.value || 12),
      orderTime: Number(printFieldFontInputs.orderTime?.value || 11),
      amount: Number(printFieldFontInputs.amount?.value || 12),
      paymentMethod: Number(printFieldFontInputs.paymentMethod?.value || 11),
      productInfo: Number(printFieldFontInputs.productInfo?.value || 11),
      recipientInfo: Number(printFieldFontInputs.recipientInfo?.value || 11),
      customerNote: Number(printFieldFontInputs.customerNote?.value || 11)
    },
    printOptions: {
      includeStoreName: els.printIncludeStoreName.checked,
      includeOrderNumber: els.printIncludeOrderNumber.checked,
      includeOrderTime: els.printIncludeOrderTime.checked,
      includeAmount: els.printIncludeAmount.checked,
      includePaymentMethod: els.printIncludePaymentMethod.checked,
      includeProductInfo: els.printIncludeProductInfo.checked,
      includeRecipientInfo: els.printIncludeRecipientInfo.checked,
      includeCustomerNote: els.printIncludeCustomerNote.checked
    },
    printFieldOrder: {
      storeName: Number(els.printOrderStoreName.value || 1),
      orderNumber: Number(els.printOrderOrderNumber.value || 2),
      orderTime: Number(els.printOrderOrderTime.value || 3),
      amount: Number(els.printOrderAmount.value || 4),
      paymentMethod: Number(els.printOrderPaymentMethod.value || 5),
      productInfo: Number(els.printOrderProductInfo.value || 6),
      recipientInfo: Number(els.printOrderRecipientInfo.value || 7),
      customerNote: Number(els.printOrderCustomerNote.value || 8)
    }
  };
}

function rememberCurrentConfigDraft() {
  saveRememberedConfig(collectConfigForm());
}

async function saveConfig(event) {
  event.preventDefault();
  setButtonsDisabled(true);
  setText(els.configMessage, "正在保存配置...");

  try {
    const response = await fetch("/api/config", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ config: collectConfigForm() })
    });
    const result = await response.json();
    if (!response.ok || !result.ok) {
      throw new Error(result.error || `Config save failed: ${response.status}`);
    }

    if (result.snapshot) {
      render(result.snapshot);
      saveRememberedConfig(result.snapshot.editableConfig || collectConfigForm());
    }

    setText(els.configMessage, "配置已保存并应用到当前服务。");
  } catch (error) {
    setText(els.configMessage, `保存失败：${error.message}`);
  } finally {
    setButtonsDisabled(false);
  }
}

async function loadStatus() {
  const response = await fetch("/api/status");
  if (!response.ok) {
    throw new Error(`Status load failed: ${response.status}`);
  }

  return response.json();
}

async function refreshLoop() {
  try {
    const snapshot = await loadStatus();
    render(snapshot);
  } catch (error) {
    setText(els.actionMessage, `状态刷新失败：${error.message}`);
  }
}

document.querySelectorAll("[data-action]").forEach((button) => {
  button.addEventListener("click", () => runAction(button.dataset.action));
});

els.configForm.querySelectorAll("input, select, textarea").forEach((field) => {
  field.addEventListener("input", rememberCurrentConfigDraft);
  field.addEventListener("change", rememberCurrentConfigDraft);
});

els.configForm.addEventListener("submit", saveConfig);

await refreshLoop();
window.setInterval(refreshLoop, 5000);
