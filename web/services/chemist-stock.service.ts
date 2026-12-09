import { OrderStatus } from "@prisma/client";
import { db } from "@/lib/db";
import {
  aggregateInvoicedMedicines,
  type InvoicedChemistStockContext,
  type RawInvoicedLine,
} from "@/lib/chemist-stock";

export class ChemistStockNotFoundError extends Error {
  constructor(message = "Chemist not found") {
    super(message);
  }
}

export class ChemistStockService {
  /**
   * Returns all distinct products previously invoiced to `chemistId`
   * (excluding CANCELLED orders), together with their latest prior leftover count.
   * Strictly READ-ONLY.
   */
  static async getInvoicedMedicinesForChemist(
    chemistId: string
  ): Promise<InvoicedChemistStockContext> {
    const chemist = await db.chemist.findUnique({
      where: { id: chemistId },
      select: { id: true, name: true },
    });
    if (!chemist) {
      throw new ChemistStockNotFoundError();
    }

    const [invoices, priorAudits] = await Promise.all([
      db.invoice.findMany({
        where: {
          order: {
            chemistId,
            status: { not: OrderStatus.CANCELLED },
          },
        },
        select: {
          id: true,
          invoiceNo: true,
          createdAt: true,
          order: {
            select: {
              status: true,
              items: {
                select: {
                  productId: true,
                  quantity: true,
                  freeQty: true,
                  batchNo: true,
                  expDate: true,
                  product: {
                    select: {
                      name: true,
                      sku: true,
                      packSize: true,
                    },
                  },
                },
              },
            },
          },
        },
        orderBy: { createdAt: "asc" },
      }),
      db.chemistStockAudit.findMany({
        where: { chemistId },
        select: {
          productId: true,
          leftoverQty: true,
          recordedAt: true,
        },
        orderBy: { recordedAt: "desc" },
      }),
    ]);

    const lines: RawInvoicedLine[] = [];
    for (const inv of invoices) {
      for (const item of inv.order.items) {
        lines.push({
          invoiceId: inv.id,
          invoiceNo: inv.invoiceNo,
          invoiceCreatedAt: inv.createdAt,
          orderStatus: inv.order.status,
          productId: item.productId,
          productName: item.product.name,
          sku: item.product.sku,
          packSize: item.product.packSize,
          quantity: item.quantity,
          freeQty: item.freeQty,
          batchNo: item.batchNo,
          expDate: item.expDate,
        });
      }
    }

    return aggregateInvoicedMedicines({
      chemistId: chemist.id,
      chemistName: chemist.name,
      lines,
      priorAudits,
    });
  }
}
