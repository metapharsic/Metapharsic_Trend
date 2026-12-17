import { Suspense } from "react";
import type { Metadata } from "next";
import { PurchaseInvoiceLoader } from "@/components/purchases/purchase-invoice-loader";

export const metadata: Metadata = {
  title: "Supplier Purchase Bills & GRN | Metapharsic ERP",
  description:
    "Load full inward vendor GST invoices, manage suppliers, multi-batch expiry lots, Old vs New MRP revisions, and Accounts Payable ledger.",
};

export default function PurchasesPage({
  searchParams,
}: {
  searchParams?: { scope?: string };
}) {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-slate-400">Loading purchase module...</div>}>
      <PurchaseInvoiceLoader initialScopeParam={searchParams?.scope ?? null} />
    </Suspense>
  );
}
