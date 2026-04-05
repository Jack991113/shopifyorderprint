import fs from "node:fs";
import path from "node:path";

const MAX_SEEN = 1000;
const MAX_SKIPPED = 1000;
const MAX_RECENT_PRINTS = 100;

function ensureParent(filePath) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
}

export function loadState(filePath) {
  ensureParent(filePath);

  if (!fs.existsSync(filePath)) {
    return {
      initialized: false,
      seenOrderIds: [],
      skippedOrderIds: [],
      recentPrints: [],
      lastPollAt: null,
      lastError: null
    };
  }

  const state = JSON.parse(fs.readFileSync(filePath, "utf8"));
  state.initialized = Boolean(state.initialized);
  state.seenOrderIds = Array.isArray(state.seenOrderIds) ? state.seenOrderIds : [];
  state.skippedOrderIds = Array.isArray(state.skippedOrderIds) ? state.skippedOrderIds : [];
  state.recentPrints = Array.isArray(state.recentPrints) ? state.recentPrints : [];
  state.lastPollAt = state.lastPollAt || null;
  state.lastError = state.lastError || null;
  return state;
}

export function saveState(filePath, state) {
  ensureParent(filePath);
  fs.writeFileSync(filePath, JSON.stringify(state, null, 2));
}

export function markSeen(state, orderId) {
  const seen = new Set(state.seenOrderIds || []);
  seen.add(String(orderId));
  state.seenOrderIds = Array.from(seen).slice(-MAX_SEEN);
}

export function hasSeen(state, orderId) {
  return (state.seenOrderIds || []).includes(String(orderId));
}

export function markSkipped(state, orderId) {
  const skipped = new Set(state.skippedOrderIds || []);
  skipped.add(String(orderId));
  state.skippedOrderIds = Array.from(skipped).slice(-MAX_SKIPPED);
}

export function hasSkipped(state, orderId) {
  return (state.skippedOrderIds || []).includes(String(orderId));
}

export function recordPrint(state, order) {
  const entry = {
    id: String(order.id),
    name: order.name,
    total: `${order.currency} ${order.current_total_price}`,
    customer:
      `${order.customer?.last_name || ""} ${order.customer?.first_name || ""}`.trim() ||
      order.customer?.email ||
      "Guest",
    products: (order.line_items || []).map((item) => item.name),
    createdAt: order.created_at,
    printedAt: new Date().toISOString()
  };

  state.recentPrints = [...(state.recentPrints || []), entry].slice(-MAX_RECENT_PRINTS);
}
