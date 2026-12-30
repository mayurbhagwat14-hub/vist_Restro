const escapeHtml = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

/** Prints a kitchen order ticket (items and instructions only, no prices) on an 80mm printer. */
export function printKot(order, prepTimeMinutes) {
  const items = Array.isArray(order?.items) ? order.items : [];
  const createdAt = order?.createdAt ? new Date(order.createdAt) : new Date();
  const rows = items
    .map((item) => {
      const details = [item.variantName, item.notes].filter(Boolean).map(escapeHtml).join(" - ");
      return `<tr><td class="qty">${escapeHtml(item.quantity || 1)} x</td><td>${escapeHtml(item.name || "Item")}${
        details ? `<div class="small">${details}</div>` : ""
      }</td></tr>`;
    })
    .join("");

  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  document.body.appendChild(frame);

  const doc = frame.contentDocument;
  doc.open();
  doc.write(`<!doctype html><html><head><title>KOT ${escapeHtml(order?.orderId)}</title><style>
    @page { size: 80mm auto; margin: 4mm; }
    body { font-family: Arial, sans-serif; font-size: 14px; color: #000; margin: 0; }
    h1 { font-size: 18px; text-align: center; margin: 0 0 6px; }
    table { width: 100%; border-collapse: collapse; border-top: 1px dashed #000; border-bottom: 1px dashed #000; margin: 8px 0; }
    td { padding: 5px 0; vertical-align: top; font-weight: bold; font-size: 16px; }
    .qty { width: 44px; white-space: nowrap; }
    .small { font-size: 12px; font-weight: normal; }
  </style></head><body>
    <h1>KOT</h1>
    <div><b>Order:</b> ${escapeHtml(order?.orderId)}</div>
    <div><b>Time:</b> ${escapeHtml(createdAt.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }))}</div>
    ${prepTimeMinutes ? `<div><b>Prepare in:</b> ${escapeHtml(prepTimeMinutes)} mins</div>` : ""}
    <table>${rows}</table>
    ${order?.restaurantNote ? `<div><b>Note:</b> ${escapeHtml(order.restaurantNote)}</div>` : ""}
    <div><b>Cutlery:</b> ${order?.sendCutlery === false ? "Do not send" : "Send"}</div>
  </body></html>`);
  doc.close();

  const printWindow = frame.contentWindow;
  printWindow.onafterprint = () => frame.remove();
  printWindow.focus();
  printWindow.print();
}
