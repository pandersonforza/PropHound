import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";

export async function GET(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { searchParams } = request.nextUrl;
    const group = searchParams.get("group");
    const status = searchParams.get("status");
    const search = searchParams.get("search");

    const projects = await prisma.project.findMany({
      where: {
        ...(group ? { projectGroup: group } : {}),
        ...(status ? { status } : {}),
        ...(search
          ? {
              OR: [
                { name: { contains: search, mode: "insensitive" } },
                { address: { contains: search, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      select: { id: true, name: true },
    });

    const projectIds = projects.map((p) => p.id);

    if (projectIds.length === 0) {
      return NextResponse.json({
        weeks: [],
        periods: { days30: 0, days60: 0, days90: 0 },
        projectCount: 0,
        totalAmount: 0,
      });
    }

    // Build week boundaries: week 1 = current calendar week (Mon–Sun), going back 12 weeks
    const now = new Date();
    const dayOfWeek = now.getDay(); // 0=Sun
    const daysToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
    const currentWeekStart = new Date(now);
    currentWeekStart.setHours(0, 0, 0, 0);
    currentWeekStart.setDate(currentWeekStart.getDate() - daysToMonday);

    const twelveWeeksAgoStart = new Date(currentWeekStart);
    twelveWeeksAgoStart.setDate(twelveWeeksAgoStart.getDate() - 11 * 7);

    const ninetyDaysAgo = new Date(now);
    ninetyDaysAgo.setDate(ninetyDaysAgo.getDate() - 90);
    ninetyDaysAgo.setHours(0, 0, 0, 0);

    // Fetch all invoices covering both windows (90 days can extend slightly past 12 weeks)
    const cutoff = twelveWeeksAgoStart < ninetyDaysAgo ? twelveWeeksAgoStart : ninetyDaysAgo;

    const invoices = await prisma.invoice.findMany({
      where: {
        projectId: { in: projectIds },
        date: { gte: cutoff },
      },
      select: { amount: true, date: true },
    });

    // Build 12-week buckets
    const weeks: {
      weekNumber: number;
      startDate: string;
      endDate: string;
      amount: number;
      changePercent: number | null;
    }[] = [];

    for (let i = 0; i < 12; i++) {
      const weekStart = new Date(currentWeekStart);
      weekStart.setDate(weekStart.getDate() - i * 7);
      const weekEnd = new Date(weekStart);
      weekEnd.setDate(weekEnd.getDate() + 6);
      weekEnd.setHours(23, 59, 59, 999);

      const amount = invoices
        .filter((inv) => {
          const d = new Date(inv.date).getTime();
          return d >= weekStart.getTime() && d <= weekEnd.getTime();
        })
        .reduce((s, inv) => s + inv.amount, 0);

      weeks.push({
        weekNumber: i + 1,
        startDate: weekStart.toISOString(),
        endDate: weekEnd.toISOString(),
        amount,
        changePercent: null,
      });
    }

    // % change: week i vs week i+1 (older)
    for (let i = 0; i < weeks.length - 1; i++) {
      const prior = weeks[i + 1].amount;
      if (prior === 0) {
        weeks[i].changePercent = weeks[i].amount > 0 ? null : 0;
      } else {
        weeks[i].changePercent = ((weeks[i].amount - prior) / prior) * 100;
      }
    }

    // Rolling 30/60/90-day totals
    const days30Start = new Date(now);
    days30Start.setDate(days30Start.getDate() - 30);
    days30Start.setHours(0, 0, 0, 0);

    const days60Start = new Date(now);
    days60Start.setDate(days60Start.getDate() - 60);
    days60Start.setHours(0, 0, 0, 0);

    const days90Start = new Date(now);
    days90Start.setDate(days90Start.getDate() - 90);
    days90Start.setHours(0, 0, 0, 0);

    const days30 = invoices
      .filter((inv) => new Date(inv.date) >= days30Start)
      .reduce((s, inv) => s + inv.amount, 0);

    const days60 = invoices
      .filter((inv) => new Date(inv.date) >= days60Start)
      .reduce((s, inv) => s + inv.amount, 0);

    const days90 = invoices
      .filter((inv) => new Date(inv.date) >= days90Start)
      .reduce((s, inv) => s + inv.amount, 0);

    return NextResponse.json({
      weeks,
      periods: { days30, days60, days90 },
      projectCount: projects.length,
      totalAmount: weeks.reduce((s, w) => s + w.amount, 0),
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
