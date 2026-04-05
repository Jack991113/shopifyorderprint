import test from "node:test";
import assert from "node:assert/strict";
import { formatOrderSlip } from "../src/formatter.js";

test("formatOrderSlip prints selected sections and variant details", () => {
  const text = formatOrderSlip(
    {
      name: "#1001",
      currency: "JPY",
      current_total_price: "3980.00",
      financial_status: "PAID",
      payment_gateway_names: ["Visa"],
      customer: {
        first_name: "Hanako",
        last_name: "Yamada",
        email: "hanako@example.com",
        phone: "0900000000"
      },
      shipping_address: {
        name: "山田花子",
        phone: "0900000000",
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
          line_total_amount: "3980.00",
          line_total_currency: "JPY"
        }
      ]
    },
    {
      includeStoreName: true,
      includeOrderNumber: true,
      includeAmount: true,
      includePaymentMethod: true,
      includeProductInfo: true,
      includeRecipientInfo: true
    },
    {
      storeDisplayName: "Your Store",
      storeDomain: "your-store.myshopify.com"
    }
  );

  assert.match(text, /Your Store/);
  assert.match(text, /Order: #1001/);
  assert.match(text, /Amount: JPY 3980.00/);
  assert.match(text, /Pay: Visa \(PAID\)/);
  assert.match(text, /1\. Sample Product/);
  assert.match(text, /- M/);
  assert.match(text, /- 5\+2/);
  assert.match(text, /Name: 山田花子/);
});

test("formatOrderSlip honors disabled sections", () => {
  const text = formatOrderSlip(
    {
      name: "#1002",
      currency: "JPY",
      current_total_price: "1000.00",
      payment_gateway_names: ["PayPal"],
      customer: {},
      shipping_address: {},
      line_items: []
    },
    {
      includeStoreName: false,
      includeOrderNumber: true,
      includeAmount: false,
      includePaymentMethod: false,
      includeProductInfo: false,
      includeRecipientInfo: false
    },
    {
      storeDisplayName: "Your Store",
      storeDomain: "your-store.myshopify.com"
    }
  );

  assert.match(text, /Order: #1002/);
  assert.doesNotMatch(text, /Amount:/);
  assert.doesNotMatch(text, /Pay:/);
  assert.doesNotMatch(text, /Receiver:/);
  assert.doesNotMatch(text, /Items:/);
});
