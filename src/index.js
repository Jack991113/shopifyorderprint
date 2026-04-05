import {
  config,
  getEditableConfig,
  saveEditableConfig
} from "./config.js";
import { buildOrderPrintDocument, formatOrderSlip } from "./formatter.js";
import {
  savePrintJob,
  printTextFile,
  listPrinters,
  createSamplePrint
} from "./printer.js";
import { createTokenProvider } from "./shopify-auth.js";
import { fetchRecentOrders } from "./shopify.js";
import {
  loadState,
  saveState,
  hasSeen,
  markSeen,
  recordPrint,
  markSkipped,
  hasSkipped
} from "./state-store.js";
import { startStatusServer } from "./status-server.js";

const state = loadState(config.stateFile);

let tokenProvider = buildTokenProvider();
let pollTimer = null;
let activePollPromise = null;

const runtime = {
  startedAt: new Date().toISOString(),
  phase: "booting",
  isPolling: false,
  lastAction: "starting",
  lastSuccessAt: null,
  lastPrintJobPath: null,
  lastFetchedOrders: [],
  lastFetchedRawOrders: [],
  printers: [],
  stats: {
    pollCount: 0,
    totalDetected: 0,
    totalPrinted: 0
  }
};

function buildTokenProvider() {
  return createTokenProvider({
    storeDomain: config.storeDomain,
    adminApiToken: config.adminApiToken,
    appClientId: config.appClientId,
    appClientSecret: config.appClientSecret
  });
}

function refreshTokenProvider() {
  tokenProvider = buildTokenProvider();
}

function buildPrintContext() {
  return {
    storeDomain: config.storeDomain,
    storeDisplayName: config.storeDisplayName,
    labelSize: config.labelSize,
    fontSize: config.printFontSize,
    lineSpacing: config.printLineSpacing,
    letterSpacing: config.printLetterSpacing,
    fieldGap: config.printFieldGap,
    printTemplate: config.printTemplate,
    alignment: config.printAlignment,
    fieldOrder: config.printFieldOrder,
    fieldFontSizes: config.printFieldFontSizes
  };
}

function getMissingStoreConfig() {
  const missing = [];
  if (!config.storeDomain) {
    missing.push("SHOPIFY_STORE_DOMAIN");
  }
  return missing;
}

function getMissingPrinterConfig() {
  const missing = [];
  if (!config.printerName) {
    missing.push("PRINTER_NAME");
  }
  return missing;
}

function getMissingRuntimeConfig() {
  return [...getMissingStoreConfig(), ...getMissingPrinterConfig()];
}

function updateRuntimeWaitingState(message) {
  runtime.phase = "waiting-config";
  state.lastError = message;
  saveState(config.stateFile, state);
}

function log(message) {
  console.log(`[${new Date().toISOString()}] ${message}`);
}

function summarizeOrder(order) {
  const skipped = hasSkipped(state, order.id);
  const printed = hasSeen(state, order.id) && !skipped;
  return {
    id: String(order.id),
    name: order.name,
    createdAt: order.created_at,
    total: `${order.currency} ${order.current_total_price}`,
    customer:
      `${order.customer?.last_name || ""} ${order.customer?.first_name || ""}`.trim() ||
      order.customer?.email ||
      "Guest",
    productNames: (order.line_items || []).map((item) => item.name),
    payment: (order.payment_gateway_names || []).join(", "),
    note: order.note || "",
    test: Boolean(order.test),
    printed,
    skipped
  };
}

function getServiceStartTimeMs() {
  return new Date(runtime.startedAt).getTime();
}

function isOrderBeforeServiceStart(order) {
  const createdAt = new Date(order.created_at).getTime();
  return Number.isFinite(createdAt) && createdAt < getServiceStartTimeMs();
}

function getStableOrderRank(order) {
  const numericOrderNumber = Number(order.order_number);
  if (Number.isFinite(numericOrderNumber) && numericOrderNumber > 0) {
    return numericOrderNumber;
  }

  const numericName = Number(String(order.name || "").replace(/[^0-9]/g, ""));
  if (Number.isFinite(numericName) && numericName > 0) {
    return numericName;
  }

  const numericId = Number(order.id);
  if (Number.isFinite(numericId) && numericId > 0) {
    return numericId;
  }

  return Number.MAX_SAFE_INTEGER;
}

function compareOrdersChronologically(left, right) {
  const leftCreatedAt = new Date(left.created_at).getTime();
  const rightCreatedAt = new Date(right.created_at).getTime();
  if (leftCreatedAt !== rightCreatedAt) {
    return leftCreatedAt - rightCreatedAt;
  }

  return getStableOrderRank(left) - getStableOrderRank(right);
}

function getSnapshot() {
  return {
    service: {
      phase: runtime.phase,
      isPolling: runtime.isPolling,
      startedAt: runtime.startedAt,
      lastAction: runtime.lastAction,
      lastSuccessAt: runtime.lastSuccessAt,
      lastPrintJobPath: runtime.lastPrintJobPath,
      stats: runtime.stats
    },
    connection: {
      storeDomain: config.storeDomain,
      tokenSource: tokenProvider.describe(),
      printerName: config.printerName,
      dryRun: config.dryRun,
      labelSize: config.labelSize,
      printFontSize: config.printFontSize,
      printLineSpacing: config.printLineSpacing,
      printLetterSpacing: config.printLetterSpacing,
      printFieldGap: config.printFieldGap,
      printTemplate: config.printTemplate,
      printAlignment: config.printAlignment,
      pollIntervalSeconds: Math.round(config.pollIntervalMs / 1000),
      lastPollAt: state.lastPollAt,
      lastError: state.lastError
    },
    editableConfig: getEditableConfig(),
    printers: runtime.printers,
    recentOrders: runtime.lastFetchedOrders,
    recentPrints: state.recentPrints || []
  };
}

async function refreshPrinters() {
  try {
    runtime.printers = await listPrinters();
  } catch (error) {
    runtime.printers = [];
    log(`Printer list failed: ${error.message}`);
  }
}

function buildPrintArgs(filePath) {
  return {
    printerName: config.printerName,
    filePath,
    dryRun: config.dryRun,
    paperSize: config.labelSize,
    fontSize: config.printFontSize,
    lineSpacing: config.printLineSpacing,
    letterSpacing: config.printLetterSpacing,
    alignment: config.printAlignment
  };
}

async function printPreparedOrder(order, orderNameOverride) {
  const missingPrinterConfig = getMissingPrinterConfig();
  if (missingPrinterConfig.length > 0) {
    throw new Error(`Missing config: ${missingPrinterConfig.join(", ")}`);
  }

  const printContext = buildPrintContext();
  const documentModel = buildOrderPrintDocument(order, config.printOptions, printContext);
  const content = formatOrderSlip(order, config.printOptions, printContext);
  const filePath = savePrintJob({
    printJobsDir: config.printJobsDir,
    orderName: orderNameOverride || order.name,
    content,
    persist: config.savePrintJobs
  });

  await printTextFile({
    ...buildPrintArgs(filePath),
    documentModel
  });
  runtime.lastPrintJobPath = filePath;
  return filePath;
}

async function processOrders(reason = "scheduled") {
  const missingConfig = getMissingRuntimeConfig();
  if (missingConfig.length > 0) {
    throw new Error(`Missing config: ${missingConfig.join(", ")}`);
  }

  const tokenInfo = await tokenProvider.getToken();
  const orders = await fetchRecentOrders({
    storeDomain: config.storeDomain,
    apiVersion: config.apiVersion,
    token: tokenInfo.token,
    headerType: tokenInfo.headerType
  });

  state.lastPollAt = new Date().toISOString();
  state.lastError = null;
  runtime.lastFetchedRawOrders = orders;
  runtime.lastFetchedOrders = orders.slice(0, 12).map(summarizeOrder);
  runtime.stats.pollCount += 1;
  runtime.lastAction = `poll:${reason}`;

  if (!state.initialized) {
    state.initialized = true;
  }

  const historicalOrders = orders.filter(
    (order) => !hasSeen(state, order.id) && isOrderBeforeServiceStart(order)
  );
  if (historicalOrders.length > 0) {
    for (const order of historicalOrders) {
      markSeen(state, order.id);
      markSkipped(state, order.id);
    }
    saveState(config.stateFile, state);
    log(`Skipped ${historicalOrders.length} historical orders created before service start.`);
  }

  const newOrders = orders
    .filter((order) => !hasSeen(state, order.id))
    .filter((order) => !isOrderBeforeServiceStart(order))
    .filter((order) => !(config.ignoreTestOrders && order.test))
    .sort(compareOrdersChronologically);

  runtime.stats.totalDetected += newOrders.length;

  for (const order of newOrders) {
    try {
      const filePath = await printPreparedOrder(order);
      markSeen(state, order.id);
      recordPrint(state, order);
      runtime.stats.totalPrinted += 1;
      saveState(config.stateFile, state);
      log(`${config.dryRun ? "Prepared" : "Printed"} ${order.name} -> ${filePath}`);
    } finally {
      if (!config.savePrintJobs && runtime.lastPrintJobPath) {
        try {
          await import("node:fs/promises").then((fs) => fs.unlink(runtime.lastPrintJobPath));
        } catch {
          // Ignore temp cleanup errors.
        }
      }
    }
  }

  if (newOrders.length === 0) {
    saveState(config.stateFile, state);
  }

  runtime.lastFetchedOrders = orders.slice(0, 12).map(summarizeOrder);
  runtime.lastSuccessAt = new Date().toISOString();
}

async function runPoll(reason = "scheduled") {
  if (activePollPromise) {
    return activePollPromise;
  }

  activePollPromise = (async () => {
    runtime.phase = "polling";
    runtime.isPolling = true;
    try {
      await processOrders(reason);
      runtime.phase = "watching";
    } catch (error) {
      state.lastError = error.message;
      saveState(config.stateFile, state);
      runtime.phase = "error";
      throw error;
    } finally {
      runtime.isPolling = false;
      activePollPromise = null;
    }
  })();

  return activePollPromise;
}

function schedulePolling() {
  if (pollTimer) {
    clearInterval(pollTimer);
  }

  pollTimer = setInterval(async () => {
    const missingConfig = getMissingRuntimeConfig();
    if (missingConfig.length > 0) {
      updateRuntimeWaitingState(`Missing config: ${missingConfig.join(", ")}`);
      return;
    }

    try {
      await runPoll("scheduled");
    } catch (error) {
      log(`Poll failed: ${error.message}`);
    }
  }, config.pollIntervalMs);
}

async function handleDashboardAction(action, payload = {}) {
  if (action === "poll-now") {
    const missingConfig = getMissingRuntimeConfig();
    if (missingConfig.length > 0) {
      throw new Error(`Missing config: ${missingConfig.join(", ")}`);
    }

    await runPoll("manual");
    return { ok: true, snapshot: getSnapshot() };
  }

  if (action === "test-print") {
    const missingPrinterConfig = getMissingPrinterConfig();
    if (missingPrinterConfig.length > 0) {
      throw new Error(`Missing config: ${missingPrinterConfig.join(", ")}`);
    }

    const sampleOrder = {
      name: "#TEST-0001",
      order_number: 1,
      created_at: new Date().toISOString(),
      processed_at: new Date().toISOString(),
      currency: "JPY",
      current_total_price: "3980.00",
      financial_status: "PAID",
      payment_gateway_names: ["Visa", "Mastercard"],
      note: "Please pack carefully. Live order note.",
      customer: {
        first_name: "Hanako",
        last_name: "Yamada",
        email: "demo@example.com",
        phone: "090-0000-0000"
      },
      shipping_address: {
        name: "Yamada Hanako",
        phone: "090-0000-0000",
        address1: "Shibuya 1-2-3",
        address2: "Room 405",
        city: "Tokyo",
        province: "Tokyo",
        zip: "150-0002",
        country: "Japan"
      },
      line_items: [
        {
          name: "Sample Product - M / 5+2",
          quantity: 1,
          variant_title: "M / 5+2",
          custom_attributes: [],
          line_total_amount: "2980.00",
          line_total_currency: "JPY"
        },
        {
          name: "Sample Product - L / 10+4",
          quantity: 1,
          variant_title: "L / 10+4",
          custom_attributes: [],
          line_total_amount: "1000.00",
          line_total_currency: "JPY"
        }
      ]
    };

    const sampleContent = formatOrderSlip(sampleOrder, config.printOptions, buildPrintContext());
    const sampleDocument = buildOrderPrintDocument(sampleOrder, config.printOptions, buildPrintContext());
    const filePath = await createSamplePrint({
      printerName: config.printerName,
      printJobsDir: config.printJobsDir,
      dryRun: config.dryRun,
      content: sampleContent,
      documentModel: sampleDocument,
      paperSize: config.labelSize,
      fontSize: config.printFontSize,
      lineSpacing: config.printLineSpacing,
      letterSpacing: config.printLetterSpacing,
      alignment: config.printAlignment
    });

    runtime.lastAction = "test-print";
    runtime.lastPrintJobPath = filePath;
    return { ok: true, filePath, snapshot: getSnapshot() };
  }

  if (action === "refresh-printers") {
    await refreshPrinters();
    runtime.lastAction = "refresh-printers";
    return { ok: true, snapshot: getSnapshot() };
  }

  if (action === "reprint-order") {
    const orderId =
      typeof payload.orderId === "string" || typeof payload.orderId === "number"
        ? String(payload.orderId)
        : "";
    if (!orderId) {
      throw new Error("Reprint requires exactly one order.");
    }

    const matches = runtime.lastFetchedRawOrders.filter((item) => String(item.id) === orderId);
    if (matches.length !== 1) {
      throw new Error("Selected order was not found as a single cached order. Please click poll first.");
    }

    const order = matches[0];
    if (!order) {
      throw new Error("Order not found in recent cache. Please click poll first.");
    }

    const filePath = await printPreparedOrder(order, `${order.name}_REPRINT`);
    runtime.lastAction = `reprint:${order.name}`;
    return { ok: true, filePath, orderName: order.name, snapshot: getSnapshot() };
  }

  return { ok: false, error: "Unknown action" };
}

async function handleConfigSave(input) {
  const saved = saveEditableConfig(input);
  refreshTokenProvider();
  await refreshPrinters();
  schedulePolling();
  runtime.lastAction = "save-config";

  const missingConfig = getMissingRuntimeConfig();
  try {
    if (missingConfig.length > 0) {
      runtime.phase = "waiting-config";
      state.lastError = `Missing config: ${missingConfig.join(", ")}`;
    } else {
      const tokenInfo = await tokenProvider.getToken(true);
      if (!tokenInfo.token) {
        throw new Error("No Shopify token available after saving config.");
      }
      runtime.phase = "watching";
      state.lastError = null;
    }
  } catch (error) {
    runtime.phase = "error";
    state.lastError = error.message;
  }

  saveState(config.stateFile, state);

  return {
    ok: true,
    config: saved,
    snapshot: getSnapshot()
  };
}

async function main() {
  await refreshPrinters();
  runtime.phase = "booting";

  await startStatusServer({
    port: config.statusPort,
    getSnapshot,
    getConfig: getEditableConfig,
    onAction: handleDashboardAction,
    onConfigSave: handleConfigSave
  });

  log(`Dashboard: http://127.0.0.1:${config.statusPort}`);
  if (config.dryRun) {
    log("Running in DRY_RUN mode. Orders will not be sent to the printer.");
  }

  const missingConfig = getMissingRuntimeConfig();
  if (missingConfig.length > 0) {
    updateRuntimeWaitingState(`Missing config: ${missingConfig.join(", ")}`);
  }

  let tokenReady = false;
  if (missingConfig.length === 0) {
    try {
      const tokenInfo = await tokenProvider.getToken();
      tokenReady = Boolean(tokenInfo.token);
      if (!tokenReady) {
        runtime.phase = "error";
        state.lastError =
          "No Shopify token available. Fill Admin API token or App client credentials in the UI.";
      } else {
        runtime.phase = "watching";
      }
    } catch (error) {
      runtime.phase = "error";
      state.lastError = error.message;
    }
  }

  const statusOnly = process.argv.includes("--status-only");
  const runOnce = process.argv.includes("--run-once");
  if (statusOnly) {
    log("Dashboard started in status-only mode.");
    return;
  }

  if (tokenReady) {
    try {
      await runPoll("startup");
    } catch (error) {
      runtime.phase = "error";
      state.lastError = error.message;
      saveState(config.stateFile, state);
      log(`Startup poll failed: ${error.message}`);
    }
  }

  if (runOnce) {
    log("Run-once mode finished.");
    process.exit(0);
  }

  schedulePolling();
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
