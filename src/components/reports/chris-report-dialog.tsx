"use client";

import { useState, useEffect } from "react";
import type { DocumentProps } from "@react-pdf/renderer";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Download, LoaderCircle } from "lucide-react";

function fmt(n: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(n);
}

function fmtShort(d: string) {
  return new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function fmtPct(pct: number | null) {
  if (pct === null) return "—";
  const sign = pct > 0 ? "+" : "";
  return `${sign}${pct.toFixed(1)}%`;
}

interface Week {
  weekNumber: number;
  startDate: string;
  endDate: string;
  amount: number;
  changePercent: number | null;
}

interface ReportData {
  weeks: Week[];
  periods: { days30: number; days60: number; days90: number };
  projectCount: number;
  totalAmount: number;
}

interface Props {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  group: string;
  status: string;
  search: string;
}

export function ChrisReportDialog({ open, onOpenChange, group, status, search }: Props) {
  const [data, setData] = useState<ReportData | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  useEffect(() => {
    if (!open) return;
    const params = new URLSearchParams();
    if (group !== "All") params.set("group", group);
    if (status !== "All") params.set("status", status);
    if (search) params.set("search", search);
    const qs = params.toString();

    setIsLoading(true);
    setData(null);
    fetch(`/api/reports/chris-report${qs ? `?${qs}` : ""}`)
      .then((r) => r.json())
      .then((d) => setData(d))
      .catch(() => setData(null))
      .finally(() => setIsLoading(false));
  }, [open, group, status, search]);

  const handleExport = async () => {
    if (!data) return;
    setIsExporting(true);
    try {
      const { pdf } = await import("@react-pdf/renderer");
      const { ChrisReportPDF } = await import("./chris-report-pdf");
      const React = (await import("react")).default;

      const filterLabel = [
        group !== "All" ? `Group: ${group}` : "",
        status !== "All" ? `Status: ${status}` : "",
        search ? `Search: "${search}"` : "",
      ]
        .filter(Boolean)
        .join("  |  ") || "All projects";

      const doc = React.createElement(ChrisReportPDF, {
        data,
        filterLabel,
        exportDate: new Date().toLocaleDateString("en-US", {
          year: "numeric",
          month: "long",
          day: "numeric",
        }),
      });

      const blob = await pdf(doc as React.ReactElement<DocumentProps>).toBlob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `Chris_Report_${new Date().toISOString().slice(0, 10)}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setIsExporting(false);
    }
  };

  const filterLabel = [
    group !== "All" ? group : "",
    status !== "All" ? status : "",
    search ? `"${search}"` : "",
  ]
    .filter(Boolean)
    .join(" · ") || "All projects";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-xl">Chris Report</DialogTitle>
          <DialogDescription>
            Invoice activity — {filterLabel}
          </DialogDescription>
        </DialogHeader>

        {isLoading && (
          <div className="flex items-center justify-center py-16">
            <LoaderCircle className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        )}

        {!isLoading && data && (
          <div className="space-y-6">
            {/* Period summary cards */}
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">
                Rolling Period Totals
              </p>
              <div className="grid grid-cols-3 gap-3">
                {[
                  { label: "Last 30 Days", value: data.periods.days30 },
                  { label: "Last 60 Days", value: data.periods.days60 },
                  { label: "Last 90 Days", value: data.periods.days90 },
                ].map(({ label, value }) => (
                  <div
                    key={label}
                    className="rounded-lg border border-border bg-card p-3 text-center"
                  >
                    <p className="text-xs text-muted-foreground mb-1">{label}</p>
                    <p className="text-lg font-semibold tabular-nums">{fmt(value)}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Weekly breakdown */}
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">
                Weekly Breakdown — Last 12 Weeks
              </p>
              <div className="rounded-lg border border-border overflow-hidden">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border bg-card">
                      <th className="text-left px-4 py-2.5 font-medium text-muted-foreground">Week</th>
                      <th className="text-left px-4 py-2.5 font-medium text-muted-foreground">Dates</th>
                      <th className="text-right px-4 py-2.5 font-medium text-muted-foreground">Amount</th>
                      <th className="text-right px-4 py-2.5 font-medium text-muted-foreground">vs Prior Week</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.weeks.map((w) => {
                      const pct = w.changePercent;
                      const pctColor =
                        pct === null
                          ? "text-muted-foreground"
                          : pct > 0
                          ? "text-emerald-500"
                          : pct < 0
                          ? "text-red-400"
                          : "text-muted-foreground";

                      return (
                        <tr
                          key={w.weekNumber}
                          className={`border-b border-border/50 ${
                            w.weekNumber === 1 ? "bg-primary/5" : "hover:bg-card/50"
                          } transition-colors`}
                        >
                          <td className="px-4 py-2.5 font-medium">
                            {w.weekNumber === 1 ? (
                              <span className="text-primary">This Week</span>
                            ) : (
                              `Week −${w.weekNumber - 1}`
                            )}
                          </td>
                          <td className="px-4 py-2.5 text-muted-foreground tabular-nums">
                            {fmtShort(w.startDate)} – {fmtShort(w.endDate)}
                          </td>
                          <td className="px-4 py-2.5 text-right tabular-nums font-medium">
                            {fmt(w.amount)}
                          </td>
                          <td className={`px-4 py-2.5 text-right tabular-nums text-sm ${pctColor}`}>
                            {fmtPct(pct)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-border bg-card font-semibold">
                      <td className="px-4 py-2.5" colSpan={2}>
                        12-Week Total ({data.projectCount} project{data.projectCount !== 1 ? "s" : ""})
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{fmt(data.totalAmount)}</td>
                      <td />
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            <div className="flex justify-end">
              <Button
                variant="outline"
                size="sm"
                onClick={handleExport}
                disabled={isExporting}
                className="gap-1.5"
              >
                {isExporting ? (
                  <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                Export PDF
              </Button>
            </div>
          </div>
        )}

        {!isLoading && !data && (
          <p className="text-center text-muted-foreground py-10">Failed to load report data.</p>
        )}
      </DialogContent>
    </Dialog>
  );
}
