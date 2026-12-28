import { prisma } from '@/lib/prisma';

export function formatDevFeeNumber(n: number): string {
  return `DF-${String(n).padStart(4, '0')}`;
}

/** Highest DF-XXXX number across saved invoices and the one-off counter. */
async function currentHighest(tx: Pick<typeof prisma, 'invoice' | 'devFeeCounter'>): Promise<number> {
  const [latest, counter] = await Promise.all([
    tx.invoice.findFirst({
      where: { invoiceNumber: { startsWith: 'DF-' } },
      select: { invoiceNumber: true },
      orderBy: { invoiceNumber: 'desc' },
    }),
    tx.devFeeCounter.findUnique({ where: { id: 'default' } }),
  ]);
  const match = latest?.invoiceNumber?.match(/^DF-(\d+)$/);
  const fromInvoices = match ? parseInt(match[1], 10) : 0;
  return Math.max(fromInvoices, counter?.lastNumber ?? 0);
}

/** Next number without reserving it (used for the preview and saved milestone invoices). */
export async function peekNextDevFeeNumber(): Promise<number> {
  return (await currentHighest(prisma)) + 1;
}

/** Reserve the next number so it is never handed out again. */
export async function claimNextDevFeeNumber(): Promise<number> {
  return prisma.$transaction(async (tx) => {
    const next = (await currentHighest(tx)) + 1;
    await tx.devFeeCounter.upsert({
      where: { id: 'default' },
      create: { id: 'default', lastNumber: next },
      update: { lastNumber: next },
    });
    return next;
  });
}
