import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { generateDevFeePdf } from '@/lib/generate-dev-fee-pdf';
import { claimNextDevFeeNumber, formatDevFeeNumber } from '@/lib/dev-fee-number';

export const maxDuration = 30;

/** Admin-only: render a one-off dev fee invoice PDF. Nothing is saved except the number counter. */
export async function POST(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') {
      return NextResponse.json({ error: 'Only admins can generate one-off dev fee invoices' }, { status: 403 });
    }

    const body = await request.json() as {
      projectName?: string;
      projectAddress?: string;
      lineItems?: { description: string; amount: number }[];
      vendorName?: string;
      date?: string;
      remitTo?: string;
    };

    const projectName = body.projectName?.trim() ?? '';
    const vendorName = body.vendorName?.trim() ?? '';
    const items = (body.lineItems ?? []).map((li) => ({
      name: String(li.description ?? '').trim(),
      devFee: Number(li.amount),
    }));

    if (!projectName || !vendorName || !body.date || items.length === 0) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }
    if (items.some((li) => !li.name || !Number.isFinite(li.devFee) || li.devFee === 0)) {
      return NextResponse.json({ error: 'Each line item needs a description and a non-zero amount' }, { status: 400 });
    }

    const date = new Date(`${body.date}T12:00:00`);
    if (isNaN(date.getTime())) {
      return NextResponse.json({ error: 'Invalid date' }, { status: 400 });
    }

    const invoiceNumber = formatDevFeeNumber(await claimNextDevFeeNumber());
    const meta = JSON.stringify({
      projectName,
      projectAddress: body.projectAddress?.trim() ?? '',
      milestones: items,
      approverName: null,
      remitTo: body.remitTo?.trim() || null,
    });

    const pdf = await generateDevFeePdf({
      invoiceNumber,
      vendorName,
      amount: items.reduce((s, li) => s + li.devFee, 0),
      date,
      aiNotes: `__devFeePdfMeta__${meta}`,
      project: null,
    });

    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="DevFeeInvoice_${invoiceNumber}.pdf"`,
        'X-Invoice-Number': invoiceNumber,
        'Access-Control-Expose-Headers': 'X-Invoice-Number',
      },
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.error('Failed to generate one-off dev fee PDF:', msg);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
