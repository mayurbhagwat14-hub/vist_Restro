import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { CheckCircle2, Download, Loader2, Share2, X } from "lucide-react";
import { generateThermalInvoice } from "@food/utils/generateThermalInvoice";

const formatAmount = (value) => `₹${value.toFixed(2)}`;

// Inside the mobile app's web view a page cannot tell whether a download was really saved.
const isInAppWebView = () => {
  const ua = navigator.userAgent.toLowerCase();
  return Boolean(window.flutter_inappwebview || window.ReactNativeWebView) || /; ?wv\b/.test(ua);
};

const getSavedMessage = (fileName, canShare) => {
  if (isInAppWebView()) {
    const fallback = canShare ? "tap Share to save or send it" : "take a screenshot of this invoice";
    return `Look for ${fileName} in your phone's Downloads folder. If it is not there, ${fallback}.`;
  }
  if (/iphone|ipad|ipod/i.test(navigator.userAgent)) {
    return `Look for ${fileName} in the Files app, inside Downloads.`;
  }
  return `Look for ${fileName} in your Downloads folder.`;
};

/** Shows the invoice on screen, with buttons to download or share the PDF. */
export default function InvoiceSheet({ order, onClose }) {
  const [invoice, setInvoice] = useState(null);
  const [error, setError] = useState("");
  const [savedMessage, setSavedMessage] = useState("");

  useEffect(() => {
    let isActive = true;
    generateThermalInvoice(order, "food", null, { hideGst: true, returnFile: true })
      .then((result) => isActive && setInvoice(result))
      .catch(() => isActive && setError("Could not create the invoice. Please close this and try again."));
    return () => {
      isActive = false;
    };
  }, [order]);

  const file = invoice?.file;
  const details = invoice?.details;
  const canShare = Boolean(file && navigator.canShare?.({ files: [file] }));

  const handleDownload = () => {
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = file.name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    setSavedMessage(getSavedMessage(file.name, canShare));
  };

  const handleShare = async () => {
    try {
      await navigator.share({ files: [file], title: file.name });
    } catch (shareError) {
      if (shareError?.name !== "AbortError") setSavedMessage("Could not open sharing. Please use Download.");
    }
  };

  const amountRows = details
    ? [
        ["Sub Total", details.subtotal],
        ["Delivery Charge", details.deliveryFee],
        ["Platform Fee", details.platformFee],
        ["Packaging Fee", details.packagingFee],
        ["Tax (GST)", details.taxAmount],
        ["Discount", -details.discountAmount],
      ].filter(([label, value]) => label === "Sub Total" || value !== 0)
    : [];

  return createPortal(
    <div className="fixed inset-0 z-[10010] flex items-end justify-center bg-black/60 sm:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Invoice"
        onClick={(event) => event.stopPropagation()}
        className="flex max-h-[90vh] w-full max-w-md flex-col rounded-t-2xl bg-white sm:rounded-2xl"
      >
        <div className="flex items-center justify-between border-b border-gray-200 px-4 py-3">
          <h2 className="text-lg font-bold text-gray-900">Invoice</h2>
          <button type="button" aria-label="Close invoice" onClick={onClose} className="p-2 text-gray-500">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 text-sm text-gray-800">
          {error && <p role="alert" className="py-10 text-center text-red-600">{error}</p>}
          {!error && !details && <Loader2 className="mx-auto my-10 h-7 w-7 animate-spin text-[#5C381E]" />}
          {details && (
            <>
              <p className="text-center text-base font-bold text-gray-900">VISIT RESTAURANT</p>
              <p className="mt-1 break-words text-center text-gray-600">Order #{details.orderId}</p>
              <p className="text-center text-gray-600">{details.orderDate}, {details.orderTime}</p>
              <ul className="mt-4 space-y-2 border-y border-dashed border-gray-300 py-3">
                {details.items.map((item, index) => (
                  <li key={index} className="flex justify-between gap-3">
                    <span className="min-w-0 break-words">{item.quantity} x {item.name}</span>
                    <span className="shrink-0">{formatAmount(item.amount)}</span>
                  </li>
                ))}
              </ul>
              <div className="space-y-1 py-3">
                {amountRows.map(([label, value]) => (
                  <p key={label} className="flex justify-between">
                    <span>{label}</span>
                    <span>{value < 0 ? `-${formatAmount(-value)}` : formatAmount(value)}</span>
                  </p>
                ))}
              </div>
              <p className="flex justify-between border-t border-gray-300 pt-3 text-base font-bold text-gray-900">
                <span>Grand Total</span>
                <span>{formatAmount(details.totalAmount)}</span>
              </p>
              <p className="mt-1 flex justify-between text-gray-600">
                <span>Payment Mode</span>
                <span className="uppercase">{details.paymentType}</span>
              </p>
            </>
          )}
        </div>

        {file && (
          <div
            className="border-t border-gray-200 px-4 pt-3"
            style={{ paddingBottom: "calc(1rem + var(--app-safe-bottom, 0px))" }}
          >
            {savedMessage && (
              <p role="status" className="mb-3 flex gap-2 text-sm text-gray-800">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-green-600" />
                <span className="min-w-0 break-words">{savedMessage}</span>
              </p>
            )}
            <div className="flex gap-3">
              <button
                type="button"
                onClick={handleDownload}
                className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-[#5C381E] py-3 font-semibold text-white"
              >
                <Download className="h-4 w-4" />
                Download PDF
              </button>
              {canShare && (
                <button
                  type="button"
                  onClick={handleShare}
                  className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-[#5C381E] py-3 font-semibold text-[#5C381E]"
                >
                  <Share2 className="h-4 w-4" />
                  Share
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
