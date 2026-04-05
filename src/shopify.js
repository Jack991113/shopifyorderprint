function normalizeOrder(node) {
  return {
    id: node.id,
    name: node.name,
    created_at: node.createdAt,
    current_total_price: node.currentTotalPriceSet?.shopMoney?.amount || "0",
    currency: node.currentTotalPriceSet?.shopMoney?.currencyCode || "",
    note: node.note || "",
    financial_status: node.displayFinancialStatus || "",
    payment_gateway_names: node.paymentGatewayNames || [],
    test: Boolean(node.test),
    customer: {
      first_name: node.customer?.firstName || "",
      last_name: node.customer?.lastName || "",
      email: node.customer?.email || "",
      phone: node.customer?.phone || ""
    },
    shipping_address: {
      name: node.shippingAddress?.name || "",
      phone: node.shippingAddress?.phone || "",
      address1: node.shippingAddress?.address1 || "",
      address2: node.shippingAddress?.address2 || "",
      city: node.shippingAddress?.city || "",
      province: node.shippingAddress?.province || "",
      zip: node.shippingAddress?.zip || "",
      country: node.shippingAddress?.country || ""
    },
    line_items: (node.lineItems?.nodes || []).map((item) => ({
      name: item.name,
      quantity: item.quantity,
      sku: item.sku || "",
      variant_title: item.variantTitle || "",
      custom_attributes: item.customAttributes || [],
      line_total_amount: item.discountedTotalSet?.shopMoney?.amount || "0",
      line_total_currency: item.discountedTotalSet?.shopMoney?.currencyCode || ""
    }))
  };
}

export async function fetchRecentOrders({ storeDomain, apiVersion, token, headerType }) {
  const query = `
    query RecentOrders {
      orders(first: 20, sortKey: CREATED_AT, reverse: true) {
        nodes {
          id
          name
          note
          createdAt
          test
          displayFinancialStatus
          paymentGatewayNames
          currentTotalPriceSet {
            shopMoney {
              amount
              currencyCode
            }
          }
          customer {
            firstName
            lastName
            email
            phone
          }
          shippingAddress {
            name
            phone
            address1
            address2
            city
            province
            zip
            country
          }
          lineItems(first: 20) {
            nodes {
              name
              quantity
              sku
              variantTitle
              customAttributes {
                key
                value
              }
              discountedTotalSet {
                shopMoney {
                  amount
                  currencyCode
                }
              }
            }
          }
        }
      }
    }
  `;

  const headers =
    headerType === "x-shopify-access-token"
      ? {
          "X-Shopify-Access-Token": token,
          "Content-Type": "application/json"
        }
      : {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json"
        };

  const response = await fetch(`https://${storeDomain}/admin/api/${apiVersion}/graphql.json`, {
    method: "POST",
    headers,
    body: JSON.stringify({ query })
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Shopify order fetch failed (${response.status}): ${body}`);
  }

  const payload = await response.json();
  if (payload.errors?.length) {
    throw new Error(`Shopify order fetch failed: ${payload.errors.map((error) => error.message).join("; ")}`);
  }

  return (payload.data?.orders?.nodes || []).map(normalizeOrder);
}
