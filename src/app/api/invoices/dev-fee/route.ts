import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';

export const maxDuration = 30;

/** Compute the next available DF-XXXX number from the highest existing one. */
async function getNextDevFeeNumber(): Promise<number> {
  const latest = await prisma.invoice.findFirst({
    where: { invoiceNumber: { startsWith: 'DF-' } },
    select: { invoiceNumber: true },
    orderBy: { invoiceNumber: 'desc' },
  });

  if (!latest?.invoiceNumber) return 1;
  const match = latest.invoiceNumber.match(/^DF-(\d+)$/);
  return match ? parseInt(match[1], 10) + 1 : 1;
}

function formatDevFeeNumber(n: number): string {
  return `DF-${String(n).padStart(4, '0')}`;
}

// ── GET: preview next invoice number ────────────────────────────────────────

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const next = await getNextDevFeeNumber();
    return NextResponse.json({ formatted: formatDevFeeNumber(next) });
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

// ── POST: create invoice ─────────────────────────────────────────────────────

export async function POST(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await request.json() as {
      projectId?: string;
      projectName?: string;
      projectAddress?: string;
      milestoneIds?: string[];
      lineItems?: { description: string; amount: number }[];
      vendorName: string;
      date: string;
      remitTo?: string;
      approverId?: string;
      submitForApproval?: boolean;
    };

    const { projectId, milestoneIds, vendorName, date } = body;
    const isOneOff = Array.isArray(body.lineItems) && body.lineItems.length > 0;

    const typedProjectName = body.projectName?.trim() ?? '';

    if (!vendorName?.trim() || !date || (isOneOff ? !typedProjectName : !projectId || !milestoneIds?.length)) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    if (isOneOff && user.role !== 'admin') {
      return NextResponse.json({ error: 'Only admins can create one-off dev fee invoices' }, { status: 403 });
    }

    const oneOffItems = isOneOff
      ? body.lineItems!.map((li) => ({ name: String(li.description ?? '').trim(), devFee: Number(li.amount) }))
      : [];
    if (isOneOff && oneOffItems.some((li) => !li.name || !Number.isFinite(li.devFee) || li.devFee === 0)) {
      return NextResponse.json({ error: 'Each line item needs a description and a non-zero amount' }, { status: 400 });
    }

    const parsedDate = new Date(date);
    if (isNaN(parsedDate.getTime())) {
      return NextResponse.json({ error: 'Invalid date' }, { status: 400 });
    }

    // Fetch milestones + project info in parallel (one-off invoices skip milestones)
    const [milestones, project] = await Promise.all([
      isOneOff
        ? Promise.resolve([] as { id: string; name: string; devFee: number }[])
        : prisma.milestone.findMany({
            where: { id: { in: milestoneIds }, projectId },
            select: { id: true, name: true, devFee: true },
            orderBy: { sortOrder: 'asc' },
          }),
      isOneOff
        ? Promise.resolve({ name: typedProjectName, address: body.projectAddress?.trim() ?? '' })
        : prisma.project.findUnique({
            where: { id: projectId! },
            select: { name: true, address: true },
          }),
    ]);

    if (!isOneOff && milestones.length === 0) {
      return NextResponse.json({ error: 'No matching milestones found' }, { status: 404 });
    }

    // One-off line items render in the PDF exactly like milestone rows
    const lines = isOneOff ? oneOffItems : milestones.map((m) => ({ name: m.name, devFee: m.devFee }));
    const totalAmount = lines.reduce((sum, l) => sum + l.devFee, 0);

    // Resolve optional approver
    let approverName: string | null = null;
    if (body.approverId) {
      const approver = await prisma.user.findUnique({
        where: { id: body.approverId },
        select: { name: true },
      });
      approverName = approver?.name ?? null;
    }

    // Generate invoice number
    const invoiceNumber = formatDevFeeNumber(await getNextDevFeeNumber());

    const milestoneLines = lines
      .map((l) => `${l.name}: $${l.devFee.toFixed(2)}`)
      .join('\n');

    // Store project + milestone metadata in aiNotes so the PDF endpoint can use it
    const pdfMeta = JSON.stringify({
      projectName: project?.name ?? '',
      projectAddress: project?.address ?? '',
      milestones: lines,
      approverName,
      remitTo: body.remitTo ?? null,
    });

    const invoice = await prisma.invoice.create({
      data: {
        vendorName: vendorName.trim(),
        invoiceNumber,
        amount: totalAmount,
        date: parsedDate,
        description: `Dev Fee: ${lines.map((l) => l.name).join(', ')}`,
        projectId: isOneOff ? null : projectId,
        status: 'Submitted',
        approverId: body.approverId ?? null,
        approver: approverName,
        submittedBy: user.name,
        submittedById: user.id,
        submittedDate: new Date(),
        aiNotes: isOneOff
          ? `Dev Fee Invoice (one-off)\n\nLine items:\n${milestoneLines}\n\n__devFeePdfMeta__${pdfMeta}`
          : `Dev Fee Invoice\n\nMilestones:\n${milestoneLines}\n\n__devFeeMilestoneIds__${JSON.stringify(milestones.map((m) => m.id))}\n\n__devFeePdfMeta__${pdfMeta}`,
      },
    });

    return NextResponse.json(invoice, { status: 201 });
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.error('Failed to create dev fee invoice:', msg);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
