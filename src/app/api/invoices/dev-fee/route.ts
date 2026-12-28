import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { formatDevFeeNumber, peekNextDevFeeNumber } from '@/lib/dev-fee-number';

export const maxDuration = 30;

// ── GET: preview next invoice number ────────────────────────────────────────

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const next = await peekNextDevFeeNumber();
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
      projectId: string;
      milestoneIds: string[];
      vendorName: string;
      date: string;
      remitTo?: string;
      approverId?: string;
      submitForApproval?: boolean;
    };

    const { projectId, milestoneIds, vendorName, date } = body;

    if (!projectId || !milestoneIds?.length || !vendorName?.trim() || !date) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const parsedDate = new Date(date);
    if (isNaN(parsedDate.getTime())) {
      return NextResponse.json({ error: 'Invalid date' }, { status: 400 });
    }

    // Fetch milestones + project info in parallel
    const [milestones, project] = await Promise.all([
      prisma.milestone.findMany({
        where: { id: { in: milestoneIds }, projectId },
        select: { id: true, name: true, devFee: true },
        orderBy: { sortOrder: 'asc' },
      }),
      prisma.project.findUnique({
        where: { id: projectId },
        select: { name: true, address: true },
      }),
    ]);

    if (milestones.length === 0) {
      return NextResponse.json({ error: 'No matching milestones found' }, { status: 404 });
    }

    const totalAmount = milestones.reduce((sum, m) => sum + m.devFee, 0);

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
    const invoiceNumber = formatDevFeeNumber(await peekNextDevFeeNumber());

    const milestoneLines = milestones
      .map((m) => `${m.name}: $${m.devFee.toFixed(2)}`)
      .join('\n');

    // Store project + milestone metadata in aiNotes so the PDF endpoint can use it
    const pdfMeta = JSON.stringify({
      projectName: project?.name ?? '',
      projectAddress: project?.address ?? '',
      milestones: milestones.map((m) => ({ name: m.name, devFee: m.devFee })),
      approverName,
      remitTo: body.remitTo ?? null,
    });

    const invoice = await prisma.invoice.create({
      data: {
        vendorName: vendorName.trim(),
        invoiceNumber,
        amount: totalAmount,
        date: parsedDate,
        description: `Dev Fee: ${milestones.map((m) => m.name).join(', ')}`,
        projectId,
        status: 'Submitted',
        approverId: body.approverId ?? null,
        approver: approverName,
        submittedBy: user.name,
        submittedById: user.id,
        submittedDate: new Date(),
        aiNotes: `Dev Fee Invoice\n\nMilestones:\n${milestoneLines}\n\n__devFeeMilestoneIds__${JSON.stringify(milestones.map((m) => m.id))}\n\n__devFeePdfMeta__${pdfMeta}`,
      },
    });

    return NextResponse.json(invoice, { status: 201 });
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.error('Failed to create dev fee invoice:', msg);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
