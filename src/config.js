import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const envFile = path.join(rootDir, ".env");

function readDotEnv(filePath) {
  if (!fs.existsSync(filePath)) {
    return {};
  }

  const values = {};
  const raw = fs.readFileSync(filePath, "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) {
      continue;
    }

    const index = trimmed.indexOf("=");
    if (index === -1) {
      continue;
    }

    const key = trimmed.slice(0, index).trim();
    const value = trimmed.slice(index + 1);
    values[key] = value;
  }

  return values;
}

function loadIntoProcessEnv(values) {
  for (const [key, value] of Object.entries(values)) {
    if (!process.env[key]) {
      process.env[key] = value;
    }
  }
}

function toBoolean(value, fallback) {
  if (value == null || value === "") {
    return fallback;
  }

  return ["1", "true", "yes", "on"].includes(String(value).toLowerCase());
}

function toNumber(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function toNumberInRange(value, fallback, min, max) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    return fallback;
  }

  return Math.min(max, Math.max(min, parsed));
}

function buildFieldFontSizes(source) {
  return {
    storeName: toNumberInRange(source.PRINT_FONT_STORE_NAME, 14, 1, 48),
    orderNumber: toNumberInRange(source.PRINT_FONT_ORDER_NUMBER, 12, 1, 48),
    orderTime: toNumberInRange(source.PRINT_FONT_ORDER_TIME, 11, 1, 48),
    amount: toNumberInRange(source.PRINT_FONT_AMOUNT, 12, 1, 48),
    paymentMethod: toNumberInRange(source.PRINT_FONT_PAYMENT_METHOD, 11, 1, 48),
    productInfo: toNumberInRange(source.PRINT_FONT_PRODUCT_INFO, 11, 1, 48),
    recipientInfo: toNumberInRange(source.PRINT_FONT_RECIPIENT_INFO, 11, 1, 48),
    customerNote: toNumberInRange(source.PRINT_FONT_CUSTOMER_NOTE, 11, 1, 48)
  };
}

const initialEnv = readDotEnv(envFile);
loadIntoProcessEnv(initialEnv);

function buildConfigFromEnv(env) {
  return {
    rootDir,
    envFile,
    storeDomain: env.SHOPIFY_STORE_DOMAIN || "",
    storeDisplayName: env.SHOPIFY_STORE_DISPLAY_NAME || "",
    adminApiToken: env.SHOPIFY_ADMIN_API_TOKEN || "",
    appClientId: env.SHOPIFY_APP_CLIENT_ID || "",
    appClientSecret: env.SHOPIFY_APP_CLIENT_SECRET || "",
    apiVersion: env.SHOPIFY_API_VERSION || "2025-10",
    pollIntervalMs: toNumber(env.POLL_INTERVAL_SECONDS, 20) * 1000,
    initialSyncMode: env.INITIAL_SYNC_MODE || "skip-existing",
    printerName: env.PRINTER_NAME || "",
    dryRun: toBoolean(env.DRY_RUN, true),
    printFontSize: toNumber(env.PRINT_FONT_SIZE, 12),
    printLineSpacing: toNumberInRange(env.PRINT_LINE_SPACING, 2, 0, 24),
    printLetterSpacing: toNumberInRange(env.PRINT_LETTER_SPACING, 0, 0, 12),
    printFieldGap: toNumberInRange(env.PRINT_FIELD_GAP, 4, 0, 20),
    printTemplate: ["classic", "table-ja", "table-ja-v2"].includes(env.PRINT_TEMPLATE)
      ? env.PRINT_TEMPLATE
      : "classic",
    printAlignment: env.PRINT_ALIGNMENT || "left",
    savePrintJobs: toBoolean(env.SAVE_PRINT_JOBS, true),
    printJobsDir: path.resolve(rootDir, env.PRINT_JOBS_DIR || "./print-jobs"),
    ignoreTestOrders: toBoolean(env.IGNORE_TEST_ORDERS, true),
    statusPort: toNumber(env.STATUS_PORT, 4545),
    stateFile: path.resolve(rootDir, "./data/state.json"),
    labelSize: env.PRINT_PAPER_SIZE || "100x150mm",
    printFieldFontSizes: buildFieldFontSizes(env),
    printOptions: {
      includeStoreName: toBoolean(env.PRINT_INCLUDE_STORE_NAME, true),
      includeOrderNumber: toBoolean(env.PRINT_INCLUDE_ORDER_NUMBER, true),
      includeOrderTime: toBoolean(env.PRINT_INCLUDE_ORDER_TIME, true),
      includeAmount: toBoolean(env.PRINT_INCLUDE_AMOUNT, true),
      includePaymentMethod: toBoolean(env.PRINT_INCLUDE_PAYMENT_METHOD, true),
      includeProductInfo: toBoolean(env.PRINT_INCLUDE_PRODUCT_INFO, true),
      includeRecipientInfo: toBoolean(env.PRINT_INCLUDE_RECIPIENT_INFO, true),
      includeCustomerNote: toBoolean(env.PRINT_INCLUDE_CUSTOMER_NOTE, true)
    },
    printFieldOrder: {
      storeName: toNumber(env.PRINT_ORDER_STORE_NAME, 1),
      orderNumber: toNumber(env.PRINT_ORDER_ORDER_NUMBER, 2),
      orderTime: toNumber(env.PRINT_ORDER_ORDER_TIME, 3),
      amount: toNumber(env.PRINT_ORDER_AMOUNT, 4),
      paymentMethod: toNumber(env.PRINT_ORDER_PAYMENT_METHOD, 5),
      productInfo: toNumber(env.PRINT_ORDER_PRODUCT_INFO, 6),
      recipientInfo: toNumber(env.PRINT_ORDER_RECIPIENT_INFO, 7),
      customerNote: toNumber(env.PRINT_ORDER_CUSTOMER_NOTE, 8)
    }
  };
}

export const config = buildConfigFromEnv(process.env);

export function validateConfig() {
  const missing = [];

  if (!config.storeDomain) {
    missing.push("SHOPIFY_STORE_DOMAIN");
  }

  if (!config.printerName) {
    missing.push("PRINTER_NAME");
  }

  return missing;
}

export function getEditableConfig() {
  return {
    storeDomain: config.storeDomain,
    storeDisplayName: config.storeDisplayName,
    adminApiToken: config.adminApiToken,
    appClientId: config.appClientId,
    appClientSecret: config.appClientSecret,
    apiVersion: config.apiVersion,
    pollIntervalSeconds: Math.round(config.pollIntervalMs / 1000),
    initialSyncMode: config.initialSyncMode,
    printerName: config.printerName,
    dryRun: config.dryRun,
    printFontSize: config.printFontSize,
    printLineSpacing: config.printLineSpacing,
    printLetterSpacing: config.printLetterSpacing,
    printFieldGap: config.printFieldGap,
    printTemplate: config.printTemplate,
    printAlignment: config.printAlignment,
    savePrintJobs: config.savePrintJobs,
    ignoreTestOrders: config.ignoreTestOrders,
    labelSize: config.labelSize,
    printFieldFontSizes: { ...config.printFieldFontSizes },
    printOptions: { ...config.printOptions },
    printFieldOrder: { ...config.printFieldOrder }
  };
}

function mergeEditableConfigInput(current, input) {
  return {
    ...current,
    ...input,
    printFieldFontSizes: {
      ...(current.printFieldFontSizes || {}),
      ...(input.printFieldFontSizes || {})
    },
    printOptions: {
      ...(current.printOptions || {}),
      ...(input.printOptions || {})
    },
    printFieldOrder: {
      ...(current.printFieldOrder || {}),
      ...(input.printFieldOrder || {})
    }
  };
}

function normalizeEditableConfig(input) {
  return {
    storeDomain: String(input.storeDomain || "").trim(),
    storeDisplayName: String(input.storeDisplayName || "").trim(),
    adminApiToken: String(input.adminApiToken || "").trim(),
    appClientId: String(input.appClientId || "").trim(),
    appClientSecret: String(input.appClientSecret || "").trim(),
    apiVersion: String(input.apiVersion || "2025-10").trim() || "2025-10",
    pollIntervalSeconds: toNumber(input.pollIntervalSeconds, 20),
    initialSyncMode:
      String(input.initialSyncMode || "skip-existing").trim() || "skip-existing",
    printerName: String(input.printerName || "").trim(),
    dryRun: Boolean(input.dryRun),
    printFontSize: toNumberInRange(input.printFontSize, 12, 1, 48),
    printLineSpacing: toNumberInRange(input.printLineSpacing, 2, 0, 24),
    printLetterSpacing: toNumberInRange(input.printLetterSpacing, 0, 0, 12),
    printFieldGap: toNumberInRange(input.printFieldGap, 4, 0, 20),
    printTemplate: ["classic", "table-ja", "table-ja-v2"].includes(String(input.printTemplate || ""))
      ? String(input.printTemplate)
      : "classic",
    printAlignment: ["left", "center", "right"].includes(String(input.printAlignment || "").toLowerCase())
      ? String(input.printAlignment).toLowerCase()
      : "left",
    savePrintJobs: Boolean(input.savePrintJobs),
    ignoreTestOrders: Boolean(input.ignoreTestOrders),
    labelSize:
      ["30x40mm", "40x30mm", "100x100mm", "100x150mm", "150x100mm"].includes(
        String(input.labelSize || "")
      )
        ? String(input.labelSize)
        : "100x150mm",
    printFieldFontSizes: {
      storeName: toNumberInRange(input.printFieldFontSizes?.storeName, 14, 1, 48),
      orderNumber: toNumberInRange(input.printFieldFontSizes?.orderNumber, 12, 1, 48),
      orderTime: toNumberInRange(input.printFieldFontSizes?.orderTime, 11, 1, 48),
      amount: toNumberInRange(input.printFieldFontSizes?.amount, 12, 1, 48),
      paymentMethod: toNumberInRange(input.printFieldFontSizes?.paymentMethod, 11, 1, 48),
      productInfo: toNumberInRange(input.printFieldFontSizes?.productInfo, 11, 1, 48),
      recipientInfo: toNumberInRange(input.printFieldFontSizes?.recipientInfo, 11, 1, 48),
      customerNote: toNumberInRange(input.printFieldFontSizes?.customerNote, 11, 1, 48)
    },
    printOptions: {
      includeStoreName: Boolean(input.printOptions?.includeStoreName),
      includeOrderNumber: Boolean(input.printOptions?.includeOrderNumber),
      includeOrderTime: Boolean(input.printOptions?.includeOrderTime),
      includeAmount: Boolean(input.printOptions?.includeAmount),
      includePaymentMethod: Boolean(input.printOptions?.includePaymentMethod),
      includeProductInfo: Boolean(input.printOptions?.includeProductInfo),
      includeRecipientInfo: Boolean(input.printOptions?.includeRecipientInfo),
      includeCustomerNote: Boolean(input.printOptions?.includeCustomerNote)
    },
    printFieldOrder: {
      storeName: toNumber(input.printFieldOrder?.storeName, 1),
      orderNumber: toNumber(input.printFieldOrder?.orderNumber, 2),
      orderTime: toNumber(input.printFieldOrder?.orderTime, 3),
      amount: toNumber(input.printFieldOrder?.amount, 4),
      paymentMethod: toNumber(input.printFieldOrder?.paymentMethod, 5),
      productInfo: toNumber(input.printFieldOrder?.productInfo, 6),
      recipientInfo: toNumber(input.printFieldOrder?.recipientInfo, 7),
      customerNote: toNumber(input.printFieldOrder?.customerNote, 8)
    }
  };
}

function applyNormalizedConfig(next) {
  config.storeDomain = next.storeDomain;
  config.storeDisplayName = next.storeDisplayName;
  config.adminApiToken = next.adminApiToken;
  config.appClientId = next.appClientId;
  config.appClientSecret = next.appClientSecret;
  config.apiVersion = next.apiVersion;
  config.pollIntervalMs = next.pollIntervalSeconds * 1000;
  config.initialSyncMode = next.initialSyncMode;
  config.printerName = next.printerName;
  config.dryRun = next.dryRun;
  config.printFontSize = next.printFontSize;
  config.printLineSpacing = next.printLineSpacing;
  config.printLetterSpacing = next.printLetterSpacing;
  config.printFieldGap = next.printFieldGap;
  config.printTemplate = next.printTemplate;
  config.printAlignment = next.printAlignment;
  config.savePrintJobs = next.savePrintJobs;
  config.ignoreTestOrders = next.ignoreTestOrders;
  config.labelSize = next.labelSize;
  config.printFieldFontSizes = { ...next.printFieldFontSizes };
  config.printOptions = { ...next.printOptions };
  config.printFieldOrder = { ...next.printFieldOrder };
}

function writeEnvFile() {
  const lines = [
    `SHOPIFY_STORE_DOMAIN=${config.storeDomain}`,
    `SHOPIFY_STORE_DISPLAY_NAME=${config.storeDisplayName}`,
    `SHOPIFY_ADMIN_API_TOKEN=${config.adminApiToken}`,
    `SHOPIFY_APP_CLIENT_ID=${config.appClientId}`,
    `SHOPIFY_APP_CLIENT_SECRET=${config.appClientSecret}`,
    `SHOPIFY_API_VERSION=${config.apiVersion}`,
    `POLL_INTERVAL_SECONDS=${Math.round(config.pollIntervalMs / 1000)}`,
    `INITIAL_SYNC_MODE=${config.initialSyncMode}`,
    `PRINTER_NAME=${config.printerName}`,
    `DRY_RUN=${config.dryRun}`,
    `PRINT_FONT_SIZE=${config.printFontSize}`,
    `PRINT_LINE_SPACING=${config.printLineSpacing}`,
    `PRINT_LETTER_SPACING=${config.printLetterSpacing}`,
    `PRINT_FIELD_GAP=${config.printFieldGap}`,
    `PRINT_TEMPLATE=${config.printTemplate}`,
    `PRINT_ALIGNMENT=${config.printAlignment}`,
    `PRINT_PAPER_SIZE=${config.labelSize}`,
    `SAVE_PRINT_JOBS=${config.savePrintJobs}`,
    `PRINT_JOBS_DIR=${path.relative(rootDir, config.printJobsDir).replace(/\\/g, "/") || "./print-jobs"}`,
    `IGNORE_TEST_ORDERS=${config.ignoreTestOrders}`,
    `PRINT_INCLUDE_STORE_NAME=${config.printOptions.includeStoreName}`,
    `PRINT_INCLUDE_ORDER_NUMBER=${config.printOptions.includeOrderNumber}`,
    `PRINT_INCLUDE_ORDER_TIME=${config.printOptions.includeOrderTime}`,
    `PRINT_INCLUDE_AMOUNT=${config.printOptions.includeAmount}`,
    `PRINT_INCLUDE_PAYMENT_METHOD=${config.printOptions.includePaymentMethod}`,
    `PRINT_INCLUDE_PRODUCT_INFO=${config.printOptions.includeProductInfo}`,
    `PRINT_INCLUDE_RECIPIENT_INFO=${config.printOptions.includeRecipientInfo}`,
    `PRINT_INCLUDE_CUSTOMER_NOTE=${config.printOptions.includeCustomerNote}`,
    `PRINT_FONT_STORE_NAME=${config.printFieldFontSizes.storeName}`,
    `PRINT_FONT_ORDER_NUMBER=${config.printFieldFontSizes.orderNumber}`,
    `PRINT_FONT_ORDER_TIME=${config.printFieldFontSizes.orderTime}`,
    `PRINT_FONT_AMOUNT=${config.printFieldFontSizes.amount}`,
    `PRINT_FONT_PAYMENT_METHOD=${config.printFieldFontSizes.paymentMethod}`,
    `PRINT_FONT_PRODUCT_INFO=${config.printFieldFontSizes.productInfo}`,
    `PRINT_FONT_RECIPIENT_INFO=${config.printFieldFontSizes.recipientInfo}`,
    `PRINT_FONT_CUSTOMER_NOTE=${config.printFieldFontSizes.customerNote}`,
    `PRINT_ORDER_STORE_NAME=${config.printFieldOrder.storeName}`,
    `PRINT_ORDER_ORDER_NUMBER=${config.printFieldOrder.orderNumber}`,
    `PRINT_ORDER_ORDER_TIME=${config.printFieldOrder.orderTime}`,
    `PRINT_ORDER_AMOUNT=${config.printFieldOrder.amount}`,
    `PRINT_ORDER_PAYMENT_METHOD=${config.printFieldOrder.paymentMethod}`,
    `PRINT_ORDER_PRODUCT_INFO=${config.printFieldOrder.productInfo}`,
    `PRINT_ORDER_RECIPIENT_INFO=${config.printFieldOrder.recipientInfo}`,
    `PRINT_ORDER_CUSTOMER_NOTE=${config.printFieldOrder.customerNote}`,
    `STATUS_PORT=${config.statusPort}`
  ];

  fs.writeFileSync(envFile, `${lines.join("\n")}\n`, "utf8");
}

export function saveEditableConfig(input) {
  const merged = mergeEditableConfigInput(getEditableConfig(), input || {});
  const normalized = normalizeEditableConfig(merged);
  applyNormalizedConfig(normalized);
  writeEnvFile();
  return getEditableConfig();
}
