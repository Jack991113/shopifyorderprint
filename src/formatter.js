const PAPER_CHAR_CAPACITY = {
  "30x40mm": 10,
  "40x30mm": 14,
  "100x100mm": 30,
  "100x150mm": 32,
  "150x100mm": 46
};

const DEFAULT_FIELD_ORDER = {
  storeName: 1,
  orderNumber: 2,
  orderTime: 3,
  amount: 4,
  paymentMethod: 5,
  productInfo: 6,
  recipientInfo: 7,
  customerNote: 8
};

const DEFAULT_FIELD_FONT_SIZES = {
  storeName: 14,
  orderNumber: 12,
  orderTime: 11,
  amount: 12,
  paymentMethod: 11,
  productInfo: 11,
  recipientInfo: 11,
  customerNote: 11
};

function getFieldFontSize(config, key) {
  const configured = Number(config.fieldFontSizes?.[key]);
  if (Number.isFinite(configured) && configured > 0) {
    return configured;
  }

  const fallback = DEFAULT_FIELD_FONT_SIZES[key];
  if (Number.isFinite(fallback) && fallback > 0) {
    return fallback;
  }

  return Number(config.fontSize || 12);
}

function getLineWidth(config, fontSize) {
  const base = PAPER_CHAR_CAPACITY[config.labelSize] || 32;
  const fontPenalty = Math.max(0, Math.round((Number(fontSize || config.fontSize || 12) - 12) / 2));
  const letterSpacingPenalty = Math.max(0, Math.round(Number(config.letterSpacing || 0) / 2));
  return Math.max(8, base - fontPenalty - letterSpacingPenalty);
}

function getTableInnerWidth(config) {
  const base = PAPER_CHAR_CAPACITY[config.labelSize] || 32;
  return Math.max(18, base - 2);
}

function getCharDisplayWidth(char) {
  if (!char) {
    return 0;
  }

  const code = char.codePointAt(0) || 0;
  if (
    code >= 0x1100 &&
    (code <= 0x115f ||
      code === 0x2329 ||
      code === 0x232a ||
      (code >= 0x2e80 && code <= 0xa4cf && code !== 0x303f) ||
      (code >= 0xac00 && code <= 0xd7a3) ||
      (code >= 0xf900 && code <= 0xfaff) ||
      (code >= 0xfe10 && code <= 0xfe19) ||
      (code >= 0xfe30 && code <= 0xfe6f) ||
      (code >= 0xff00 && code <= 0xff60) ||
      (code >= 0xffe0 && code <= 0xffe6) ||
      (code >= 0x1f300 && code <= 0x1fadf) ||
      (code >= 0x20000 && code <= 0x3fffd))
  ) {
    return 2;
  }

  return 1;
}

function getDisplayWidth(text) {
  return Array.from(String(text || "")).reduce((sum, char) => sum + getCharDisplayWidth(char), 0);
}

function wrapText(text, width) {
  const input = String(text || "").trim();
  if (!input) {
    return [];
  }

  const lines = [];
  let current = "";
  let currentWidth = 0;

  for (const char of Array.from(input)) {
    if (char === "\n") {
      if (current) {
        lines.push(current);
        current = "";
        currentWidth = 0;
      }
      continue;
    }

    const charWidth = getCharDisplayWidth(char);
    if (current && currentWidth + charWidth > width) {
      lines.push(current);
      current = char;
      currentWidth = charWidth;
      continue;
    }

    current += char;
    currentWidth += charWidth;
  }

  if (current) {
    lines.push(current);
  }

  return lines;
}

function addWrappedLine(target, prefix, value, width, fontSize) {
  const available = Math.max(6, width - getDisplayWidth(prefix));
  const lines = wrapText(value, available);
  if (lines.length === 0) {
    return;
  }

  target.push({ text: `${prefix}${lines[0]}`, fontSize });
  for (const line of lines.slice(1)) {
    target.push({ text: `  ${line}`, fontSize });
  }
}

function pushPlainLine(target, text, fontSize) {
  target.push({ text, fontSize });
}

function formatCustomer(order) {
  const first = order.customer?.first_name || "";
  const last = order.customer?.last_name || "";
  const fullName = `${last} ${first}`.trim();
  return fullName || order.customer?.email || "Guest";
}

function formatRecipient(order) {
  const name = order.shipping_address?.name || formatCustomer(order);
  const phone = order.shipping_address?.phone || order.customer?.phone || "";
  const addressParts = [
    order.shipping_address?.zip,
    order.shipping_address?.province,
    order.shipping_address?.city,
    order.shipping_address?.address1,
    order.shipping_address?.address2,
    order.shipping_address?.country
  ].filter(Boolean);

  return {
    name,
    phone,
    address: addressParts.join(" ")
  };
}

function stripVariantFromName(item) {
  if (!item.variant_title) {
    return item.name;
  }

  const suffix = ` - ${item.variant_title}`;
  if (item.name.includes(suffix)) {
    return item.name.split(suffix)[0].trim();
  }

  return item.name;
}

function extractOptionParts(item) {
  const parts = [];

  if (item.variant_title) {
    for (const segment of item.variant_title.split("/")) {
      const value = segment.trim();
      if (value) {
        parts.push(value);
      }
    }
  } else if (item.name.includes(" - ")) {
    const tail = item.name.split(" - ").slice(1).join(" - ").trim();
    if (tail) {
      for (const segment of tail.split("/")) {
        const value = segment.trim();
        if (value) {
          parts.push(value);
        }
      }
    }
  }

  for (const attribute of item.custom_attributes || []) {
    if (attribute?.value) {
      parts.push(`${attribute.key}: ${attribute.value}`);
    }
  }

  return parts;
}

function formatProductBlock(item, index, width, fontSize) {
  const lines = [];
  const title = stripVariantFromName(item);
  addWrappedLine(lines, `${index + 1}. `, title, width, fontSize);

  for (const part of extractOptionParts(item)) {
    addWrappedLine(lines, "   - ", part, width, fontSize);
  }

  const qtyLabel = `Qty x${item.quantity}`;
  const amountLabel =
    item.line_total_amount && item.line_total_currency
      ? ` | ${item.line_total_currency} ${item.line_total_amount}`
      : "";
  pushPlainLine(lines, `   ${qtyLabel}${amountLabel}`, fontSize);

  return lines;
}

function formatPayment(order) {
  const methods = (order.payment_gateway_names || []).filter(Boolean);
  const base = methods.length > 0 ? methods.join(", ") : "Unknown";
  return order.financial_status ? `${base} (${order.financial_status})` : base;
}

function formatJapanDateTime(value) {
  if (!value) {
    return "";
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return String(value);
  }

  return new Intl.DateTimeFormat("ja-JP", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false
  }).format(date);
}

function formatOrderTime(order) {
  return formatJapanDateTime(order.created_at);
}

function formatPaymentTime(order) {
  return formatJapanDateTime(order.processed_at || order.closed_at || order.created_at);
}

function formatAmount(order) {
  return `${order.currency} ${order.current_total_price}`;
}

function buildBlock(key, config, lineBuilder) {
  const fontSize = getFieldFontSize(config, key);
  const width = getLineWidth(config, fontSize);
  return {
    key,
    order: config.fieldOrder?.[key] || DEFAULT_FIELD_ORDER[key] || 99,
    fontSize,
    lines: lineBuilder(width, fontSize)
  };
}

function buildClassicOrderPrintDocument(order, options = {}, config = {}) {
  const blocks = [];

  if (options.includeStoreName) {
    blocks.push(
      buildBlock("storeName", config, (width, fontSize) => {
        const lines = [];
        addWrappedLine(lines, "", config.storeDisplayName || config.storeDomain || "Store", width, fontSize);
        return lines;
      })
    );
  }

  if (options.includeOrderNumber) {
    blocks.push(
      buildBlock("orderNumber", config, (width, fontSize) => {
        const lines = [];
        addWrappedLine(lines, "Order: ", order.name, width, fontSize);
        return lines;
      })
    );
  }

  if (options.includeOrderTime) {
    blocks.push(
      buildBlock("orderTime", config, (width, fontSize) => {
        const lines = [];
        addWrappedLine(lines, "Time: ", formatOrderTime(order), width, fontSize);
        return lines;
      })
    );
  }

  if (options.includeAmount) {
    blocks.push(
      buildBlock("amount", config, (width, fontSize) => {
        const lines = [];
        addWrappedLine(lines, "Amount: ", formatAmount(order), width, fontSize);
        return lines;
      })
    );
  }

  if (options.includePaymentMethod) {
    blocks.push(
      buildBlock("paymentMethod", config, (width, fontSize) => {
        const lines = [];
        addWrappedLine(lines, "Pay: ", formatPayment(order), width, fontSize);
        return lines;
      })
    );
  }

  if (options.includeProductInfo) {
    blocks.push(
      buildBlock("productInfo", config, (width, fontSize) => {
        const lines = [{ text: "Items:", fontSize }];
        for (const [index, item] of (order.line_items || []).entries()) {
          lines.push(...formatProductBlock(item, index, width, fontSize));
        }
        return lines;
      })
    );
  }

  if (options.includeRecipientInfo) {
    blocks.push(
      buildBlock("recipientInfo", config, (width, fontSize) => {
        const recipient = formatRecipient(order);
        const lines = [{ text: "Receiver:", fontSize }];
        addWrappedLine(lines, "Name: ", recipient.name, width, fontSize);
        if (recipient.phone) {
          addWrappedLine(lines, "Tel: ", recipient.phone, width, fontSize);
        }
        if (recipient.address) {
          addWrappedLine(lines, "Addr: ", recipient.address, width, fontSize);
        }
        return lines;
      })
    );
  }

  if (options.includeCustomerNote && order.note) {
    blocks.push(
      buildBlock("customerNote", config, (width, fontSize) => {
        const lines = [{ text: "Note:", fontSize }];
        addWrappedLine(lines, "", order.note, width, fontSize);
        return lines;
      })
    );
  }

  const outputLines = [];
  const dividerFontSize = Math.max(8, Math.min(Number(config.fontSize || 12), 14));
  const footerFontSize = getFieldFontSize(config, "storeName");
  const dividerWidth = Math.max(12, Math.min(getLineWidth(config, dividerFontSize), 48));

  blocks
    .sort((left, right) => left.order - right.order)
    .forEach((block, index) => {
      outputLines.push(...block.lines);
      if (index === 0 && block.key === "storeName") {
        outputLines.push({ text: "-".repeat(dividerWidth), fontSize: dividerFontSize });
      } else if (index !== blocks.length - 1) {
        outputLines.push({ text: "", fontSize: block.fontSize });
      }
    });

  outputLines.push({ text: "-".repeat(dividerWidth), fontSize: dividerFontSize });
  outputLines.push({ text: config.storeDisplayName || "Your Store", fontSize: footerFontSize });

  return {
    labelSize: config.labelSize || "100x150mm",
    alignment: config.alignment || "left",
    lineSpacing: Number(config.lineSpacing ?? 2),
    letterSpacing: Number(config.letterSpacing ?? 0),
    fieldGap: Number(config.fieldGap ?? 4),
    defaultFontSize: Number(config.fontSize || 12),
    fontFamily: "Yu Gothic UI",
    preserveLines: false,
    lines: outputLines
  };
}

function padDisplayText(text, width, align = "left") {
  const safeText = String(text || "");
  const displayWidth = getDisplayWidth(safeText);
  const gap = Math.max(0, width - displayWidth);

  if (align === "center") {
    const leftPadding = Math.floor(gap / 2);
    const rightPadding = gap - leftPadding;
    return `${" ".repeat(leftPadding)}${safeText}${" ".repeat(rightPadding)}`;
  }

  if (align === "right") {
    return `${" ".repeat(gap)}${safeText}`;
  }

  return `${safeText}${" ".repeat(gap)}`;
}

function buildBorder(widths, left, middle, right) {
  return `${left}${widths.map((width) => "─".repeat(width)).join(middle)}${right}`;
}

function buildTableRowLines(cells, widths, aligns) {
  const wrapped = cells.map((cell, index) => {
    const lines = wrapText(cell, widths[index]);
    return lines.length > 0 ? lines : [""];
  });
  const rowHeight = Math.max(...wrapped.map((lines) => lines.length), 1);
  const output = [];

  for (let lineIndex = 0; lineIndex < rowHeight; lineIndex += 1) {
    const rowText = widths
      .map((width, index) => {
        const value = wrapped[index][lineIndex] || "";
        return padDisplayText(value, width, aligns[index] || "left");
      })
      .join("│");
    output.push(`│${rowText}│`);
  }

  return output;
}

function buildSingleCellBox(title, contentLines, width, fontSize, titleAlign = "center") {
  const normalizedContent = contentLines.length > 0 ? contentLines : [];
  const lines = [{ text: buildBorder([width], "┌", "┬", "┐"), fontSize }];
  lines.push(...buildTableRowLines([title], [width], [titleAlign]).map((text) => ({ text, fontSize })));
  if (normalizedContent.length > 0) {
    lines.push({ text: buildBorder([width], "├", "┼", "┤"), fontSize });
    lines.push(
      ...normalizedContent.flatMap((line) =>
        buildTableRowLines([line], [width], ["left"]).map((text) => ({ text, fontSize }))
      )
    );
  }
  lines.push({ text: buildBorder([width], "└", "┴", "┘"), fontSize });
  return lines;
}

function buildTwoColumnBox(headers, values, widths, fontSize) {
  const lines = [{ text: buildBorder(widths, "┌", "┬", "┐"), fontSize }];
  lines.push(
    ...buildTableRowLines(headers, widths, ["center", "center"]).map((text) => ({ text, fontSize }))
  );
  lines.push({ text: buildBorder(widths, "├", "┼", "┤"), fontSize });
  lines.push(
    ...buildTableRowLines(values, widths, ["center", "center"]).map((text) => ({ text, fontSize }))
  );
  lines.push({ text: buildBorder(widths, "└", "┴", "┘"), fontSize });
  return lines;
}

function buildItemsTable(items, widths, fontSize) {
  const lines = [{ text: buildBorder(widths, "┌", "┬", "┐"), fontSize }];
  lines.push(
    ...buildTableRowLines(["商品名", "選択内容", "数量"], widths, ["center", "center", "center"]).map(
      (text) => ({ text, fontSize })
    )
  );

  if (!items.length) {
    lines.push({ text: buildBorder(widths, "├", "┼", "┤"), fontSize });
    lines.push(
      ...buildTableRowLines(["商品なし", "-", "-"], widths, ["center", "center", "center"]).map((text) => ({
        text,
        fontSize
      }))
    );
    lines.push({ text: buildBorder(widths, "└", "┴", "┘"), fontSize });
    return lines;
  }

  items.forEach((item, index) => {
    lines.push({ text: buildBorder(widths, "├", "┼", "┤"), fontSize });
    const productName = stripVariantFromName(item);
    const optionText = extractOptionParts(item).join(" / ") || "-";
    const quantity = String(item.quantity || 1);
    lines.push(
      ...buildTableRowLines([productName, optionText, quantity], widths, ["left", "left", "center"]).map(
        (text) => ({
          text,
          fontSize
        })
      )
    );
  });

  lines.push({ text: buildBorder(widths, "└", "┴", "┘"), fontSize });
  return lines;
}

function buildJapaneseTableSections(order, options = {}, config = {}) {
  const sections = [];

  if (options.includeStoreName) {
    sections.push({
      key: "storeName",
      order: config.fieldOrder?.storeName || DEFAULT_FIELD_ORDER.storeName,
      kind: "title-box",
      fontSize: getFieldFontSize(config, "storeName"),
      title: config.storeDisplayName || config.storeDomain || "Your Store"
    });
  }

  if (options.includeOrderNumber || options.includeAmount) {
    sections.push({
      key: "orderNumber",
      order: Math.min(
        config.fieldOrder?.orderNumber || DEFAULT_FIELD_ORDER.orderNumber,
        config.fieldOrder?.amount || DEFAULT_FIELD_ORDER.amount
      ),
      kind: "two-column",
      fontSize: Math.max(getFieldFontSize(config, "orderNumber"), getFieldFontSize(config, "amount")),
      columns: [
        {
          label: options.includeOrderNumber ? "注文番号" : "",
          value: options.includeOrderNumber ? order.name : "",
          ratio: 0.42
        },
        {
          label: options.includeAmount ? "合計金額" : "",
          value: options.includeAmount ? formatAmount(order) : "",
          ratio: 0.58
        }
      ]
    });
  }

  if (options.includeOrderTime) {
    sections.push({
      key: "orderTime",
      order: config.fieldOrder?.orderTime || DEFAULT_FIELD_ORDER.orderTime,
      kind: "labeled-box",
      fontSize: getFieldFontSize(config, "orderTime"),
      label: "支払日時",
      value: formatPaymentTime(order) || "未確定"
    });
  }

  if (options.includePaymentMethod) {
    sections.push({
      key: "paymentMethod",
      order: config.fieldOrder?.paymentMethod || DEFAULT_FIELD_ORDER.paymentMethod,
      kind: "labeled-box",
      fontSize: getFieldFontSize(config, "paymentMethod"),
      label: "支払方法",
      value: formatPayment(order)
    });
  }

  if (options.includeProductInfo) {
    sections.push({
      key: "productInfo",
      order: config.fieldOrder?.productInfo || DEFAULT_FIELD_ORDER.productInfo,
      kind: "product-table",
      fontSize: getFieldFontSize(config, "productInfo"),
      columns: [
        { label: "商品名", ratio: 0.48, align: "left" },
        { label: "選択内容", ratio: 0.36, align: "left" },
        { label: "数量", ratio: 0.16, align: "center" }
      ],
      rows: (order.line_items || []).map((item) => ({
        cells: [
          stripVariantFromName(item),
          extractOptionParts(item).join(" / ") || "-",
          String(item.quantity || 1)
        ]
      }))
    });
  }

  if (options.includeCustomerNote) {
    sections.push({
      key: "customerNote",
      order: config.fieldOrder?.customerNote || DEFAULT_FIELD_ORDER.customerNote,
      kind: "labeled-box",
      fontSize: getFieldFontSize(config, "customerNote"),
      label: "備考",
      value: order.note || "なし"
    });
  }

  if (options.includeRecipientInfo) {
    const recipient = formatRecipient(order);
    const recipientParts = [];
    if (recipient.name) {
      recipientParts.push(recipient.name);
    }
    if (recipient.phone) {
      recipientParts.push(`TEL ${recipient.phone}`);
    }
    if (recipient.address) {
      recipientParts.push(recipient.address);
    }

    sections.push({
      key: "recipientInfo",
      order: config.fieldOrder?.recipientInfo || DEFAULT_FIELD_ORDER.recipientInfo,
      kind: "labeled-box",
      fontSize: getFieldFontSize(config, "recipientInfo"),
      label: "お届け先",
      value: recipientParts.join("\n") || "情報なし"
    });
  }

  return sections.sort((left, right) => left.order - right.order);
}

function getTableV2FontSize(config, key, delta = -1, min = 8) {
  return Math.max(min, getFieldFontSize(config, key) + delta);
}

function buildRecipientValue(order) {
  const recipient = formatRecipient(order);
  const recipientParts = [];
  if (recipient.name) {
    recipientParts.push(recipient.name);
  }
  if (recipient.phone) {
    recipientParts.push(`TEL ${recipient.phone}`);
  }
  if (recipient.address) {
    recipientParts.push(recipient.address);
  }

  return recipientParts.join("\n") || "情報なし";
}

function buildJapaneseTableV2Sections(order, options = {}, config = {}) {
  const sections = [];
  const metaRows = [];

  if (options.includeStoreName) {
    sections.push({
      key: "storeName",
      order: config.fieldOrder?.storeName || DEFAULT_FIELD_ORDER.storeName,
      kind: "title-box",
      fontSize: getTableV2FontSize(config, "storeName", -1, 12),
      title: config.storeDisplayName || config.storeDomain || "Your Store"
    });
  }

  if (options.includeOrderNumber || options.includeAmount) {
    metaRows.push({
      order: Math.min(
        config.fieldOrder?.orderNumber || DEFAULT_FIELD_ORDER.orderNumber,
        config.fieldOrder?.amount || DEFAULT_FIELD_ORDER.amount
      ),
      cells: [
        {
          label: options.includeOrderNumber ? "注文番号" : "",
          value: options.includeOrderNumber ? order.name : ""
        },
        {
          label: options.includeAmount ? "合計金額" : "",
          value: options.includeAmount ? formatAmount(order) : "",
          align: "right"
        }
      ]
    });
  }

  if (options.includeOrderTime || options.includePaymentMethod) {
    metaRows.push({
      order: Math.min(
        config.fieldOrder?.orderTime || DEFAULT_FIELD_ORDER.orderTime,
        config.fieldOrder?.paymentMethod || DEFAULT_FIELD_ORDER.paymentMethod
      ),
      cells: [
        {
          label: options.includeOrderTime ? "注文日時" : "",
          value: options.includeOrderTime ? formatOrderTime(order) || "未設定" : ""
        },
        {
          label: options.includePaymentMethod ? "支払方法" : "",
          value: options.includePaymentMethod ? formatPayment(order) : ""
        }
      ]
    });
  }

  if (metaRows.length > 0) {
    sections.push({
      key: "metaGridV2",
      order: Math.min(...metaRows.map((row) => row.order)),
      kind: "meta-grid-v2",
      fontSize: Math.max(
        getTableV2FontSize(config, "orderNumber", 0, 10),
        getTableV2FontSize(config, "amount", 0, 10),
        getTableV2FontSize(config, "orderTime", -1, 9),
        getTableV2FontSize(config, "paymentMethod", -1, 9)
      ),
      columns: [{ ratio: 0.5 }, { ratio: 0.5 }],
      rows: metaRows
        .sort((left, right) => left.order - right.order)
        .map((row) => ({ cells: row.cells }))
    });
  }

  if (options.includeProductInfo) {
    sections.push({
      key: "productInfo",
      order: config.fieldOrder?.productInfo || DEFAULT_FIELD_ORDER.productInfo,
      kind: "product-grid-v2",
      fontSize: getTableV2FontSize(config, "productInfo", 0, 10),
      title: "商品明細",
      columns: [
        { label: "商品名", ratio: 0.42, align: "left" },
        { label: "選択内容", ratio: 0.43, align: "left" },
        { label: "数量", ratio: 0.15, align: "center" }
      ],
      rows: (order.line_items || []).map((item) => ({
        cells: [
          stripVariantFromName(item),
          extractOptionParts(item).join(" / ") || "指定なし",
          `x${item.quantity || 1}`
        ]
      }))
    });
  }

  if (options.includeCustomerNote) {
    sections.push({
      key: "customerNote",
      order: config.fieldOrder?.customerNote || DEFAULT_FIELD_ORDER.customerNote,
      kind: "labeled-box",
      fontSize: getTableV2FontSize(config, "customerNote", -1, 9),
      label: "備考",
      value: order.note || "なし"
    });
  }

  if (options.includeRecipientInfo) {
    sections.push({
      key: "recipientInfo",
      order: config.fieldOrder?.recipientInfo || DEFAULT_FIELD_ORDER.recipientInfo,
      kind: "labeled-box",
      fontSize: getTableV2FontSize(config, "recipientInfo", -1, 9),
      label: "お届け先",
      value: buildRecipientValue(order)
    });
  }

  return sections.sort((left, right) => left.order - right.order);

  if (options.includeStoreName) {
    sections.push({
      key: "storeName",
      order: config.fieldOrder?.storeName || DEFAULT_FIELD_ORDER.storeName,
      kind: "title-box",
      fontSize: getTableV2FontSize(config, "storeName", -2, 10),
      title: config.storeDisplayName || config.storeDomain || "Your Store"
    });
  }

  if (options.includeOrderNumber || options.includeAmount) {
    sections.push({
      key: "orderNumber",
      order: Math.min(
        config.fieldOrder?.orderNumber || DEFAULT_FIELD_ORDER.orderNumber,
        config.fieldOrder?.amount || DEFAULT_FIELD_ORDER.amount
      ),
      kind: "two-column",
      fontSize: Math.max(
        getTableV2FontSize(config, "orderNumber", -1, 8),
        getTableV2FontSize(config, "amount", -1, 8)
      ),
      columns: [
        {
          label: options.includeOrderNumber ? "注文番号" : "",
          value: options.includeOrderNumber ? order.name : "",
          ratio: 0.46
        },
        {
          label: options.includeAmount ? "合計金額" : "",
          value: options.includeAmount ? formatAmount(order) : "",
          ratio: 0.54
        }
      ]
    });
  }

  if (options.includeOrderTime && options.includePaymentMethod) {
    sections.push({
      key: "orderTimePaymentV2",
      order: Math.min(
        config.fieldOrder?.orderTime || DEFAULT_FIELD_ORDER.orderTime,
        config.fieldOrder?.paymentMethod || DEFAULT_FIELD_ORDER.paymentMethod
      ),
      kind: "two-column",
      fontSize: Math.max(
        getTableV2FontSize(config, "orderTime", -1, 8),
        getTableV2FontSize(config, "paymentMethod", -1, 8)
      ),
      columns: [
        {
          label: "支払日時",
          value: formatPaymentTime(order) || "未確定",
          ratio: 0.5
        },
        {
          label: "支払方法",
          value: formatPayment(order),
          ratio: 0.5
        }
      ]
    });
  } else {
    if (options.includeOrderTime) {
      sections.push({
        key: "orderTime",
        order: config.fieldOrder?.orderTime || DEFAULT_FIELD_ORDER.orderTime,
        kind: "labeled-box",
        fontSize: getTableV2FontSize(config, "orderTime", -1, 8),
        label: "支払日時",
        value: formatPaymentTime(order) || "未確定"
      });
    }

    if (options.includePaymentMethod) {
      sections.push({
        key: "paymentMethod",
        order: config.fieldOrder?.paymentMethod || DEFAULT_FIELD_ORDER.paymentMethod,
        kind: "labeled-box",
        fontSize: getTableV2FontSize(config, "paymentMethod", -1, 8),
        label: "支払方法",
        value: formatPayment(order)
      });
    }
  }

  if (options.includeProductInfo) {
    sections.push({
      key: "productInfo",
      order: config.fieldOrder?.productInfo || DEFAULT_FIELD_ORDER.productInfo,
      kind: "product-list-v2",
      fontSize: getTableV2FontSize(config, "productInfo", -1, 8),
      title: "商品詳細",
      rows: (order.line_items || []).map((item) => ({
        name: stripVariantFromName(item),
        optionText: extractOptionParts(item).join(" / ") || "指定なし",
        quantity: `x${item.quantity || 1}`
      }))
    });
  }

  if (options.includeCustomerNote) {
    sections.push({
      key: "customerNote",
      order: config.fieldOrder?.customerNote || DEFAULT_FIELD_ORDER.customerNote,
      kind: "labeled-box",
      fontSize: getTableV2FontSize(config, "customerNote", -1, 8),
      label: "備考",
      value: order.note || "なし"
    });
  }

  if (options.includeRecipientInfo) {
    const recipient = formatRecipient(order);
    const recipientParts = [];
    if (recipient.name) {
      recipientParts.push(recipient.name);
    }
    if (recipient.phone) {
      recipientParts.push(`TEL ${recipient.phone}`);
    }
    if (recipient.address) {
      recipientParts.push(recipient.address);
    }

    sections.push({
      key: "recipientInfo",
      order: config.fieldOrder?.recipientInfo || DEFAULT_FIELD_ORDER.recipientInfo,
      kind: "labeled-box",
      fontSize: getTableV2FontSize(config, "recipientInfo", -1, 8),
      label: "お届け先",
      value: recipientParts.join("\n") || "情報なし"
    });
  }

  return sections.sort((left, right) => left.order - right.order);
}

function buildJapanesePreviewLines(sections) {
  const outputLines = [];

  for (const section of sections) {
    if (section.kind === "meta-grid-v2") {
      for (const row of section.rows || []) {
        for (const cell of row.cells || []) {
          if ((cell?.label || cell?.value) && String(cell?.value || cell?.label || "").trim()) {
            outputLines.push({
              text: `${cell.label || ""}: ${cell.value || ""}`.trim(),
              fontSize: section.fontSize
            });
          }
        }
      }
      continue;
    }

    if (section.kind === "product-grid-v2") {
      outputLines.push({ text: section.title || "商品明細", fontSize: section.fontSize });
      for (const row of section.rows || []) {
        outputLines.push({
          text: `${row.cells?.[0] || ""} | ${row.cells?.[1] || ""} | ${row.cells?.[2] || ""}`,
          fontSize: section.fontSize
        });
      }
      continue;
    }

    if (section.kind === "title-box") {
      outputLines.push({ text: section.title, fontSize: section.fontSize });
      continue;
    }

    if (section.kind === "two-column") {
      const left = section.columns[0];
      const right = section.columns[1];
      outputLines.push({ text: `${left.label}: ${left.value}`, fontSize: section.fontSize });
      outputLines.push({ text: `${right.label}: ${right.value}`, fontSize: section.fontSize });
      continue;
    }

    if (section.kind === "product-table") {
      outputLines.push({ text: "商品一覧", fontSize: section.fontSize });
      for (const row of section.rows) {
        outputLines.push({
          text: `${row.cells[0]} | ${row.cells[1]} | ${row.cells[2]}`,
          fontSize: section.fontSize
        });
      }
      continue;
    }

    if (section.kind === "product-list-v2") {
      outputLines.push({ text: section.title || "商品詳細", fontSize: section.fontSize });
      for (const row of section.rows) {
        outputLines.push({
          text: `${row.name} | ${row.optionText} | ${row.quantity}`,
          fontSize: section.fontSize
        });
      }
      continue;
    }

    outputLines.push({ text: `${section.label}: ${section.value}`, fontSize: section.fontSize });
  }

  return outputLines;
}

function buildJapaneseTablePrintDocument(order, options = {}, config = {}) {
  const totalWidth = getTableInnerWidth(config);
  if (totalWidth < 24) {
    return buildClassicOrderPrintDocument(order, options, config);
  }

  const sections = buildJapaneseTableSections(order, options, config);
  return {
    labelSize: config.labelSize || "100x150mm",
    layout: "table-ja",
    alignment: "left",
    lineSpacing: Number(config.lineSpacing ?? 0),
    letterSpacing: Number(config.letterSpacing ?? 0),
    fieldGap: Number(config.fieldGap ?? 4),
    defaultFontSize: Number(config.fontSize || 12),
    fontFamily: "Meiryo UI",
    preserveLines: false,
    sections,
    lines: buildJapanesePreviewLines(sections)
  };
}

function buildJapaneseTableV2PrintDocument(order, options = {}, config = {}) {
  const totalWidth = getTableInnerWidth(config);
  if (totalWidth < 24) {
    return buildClassicOrderPrintDocument(order, options, config);
  }

  const sections = buildJapaneseTableV2Sections(order, options, config);
  return {
    labelSize: config.labelSize || "100x150mm",
    layout: "table-ja-v2",
    alignment: "left",
    lineSpacing: Number(config.lineSpacing ?? 0),
    letterSpacing: Number(config.letterSpacing ?? 0),
    fieldGap: Number(config.fieldGap ?? 2),
    defaultFontSize: Number(config.fontSize || 12),
    fontFamily: "Yu Gothic UI",
    preserveLines: false,
    sections,
    lines: buildJapanesePreviewLines(sections)
  };
}

export function buildOrderPrintDocument(order, options = {}, config = {}) {
  const template = config.printTemplate || "classic";
  if (template === "table-ja-v2") {
    return buildJapaneseTableV2PrintDocument(order, options, config);
  }
  if (template === "table-ja") {
    return buildJapaneseTablePrintDocument(order, options, config);
  }

  return buildClassicOrderPrintDocument(order, options, config);
}

export function formatOrderSlip(order, options = {}, config = {}) {
  const document = buildOrderPrintDocument(order, options, config);
  return document.lines.map((line) => line.text).join("\r\n");
}
