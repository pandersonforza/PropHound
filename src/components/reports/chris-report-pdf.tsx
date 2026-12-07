import {
  Document,
  Page,
  View,
  Text,
  StyleSheet,
} from "@react-pdf/renderer";

const fmt = (n: number) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(n);

function fmtShort(d: string) {
  return new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function fmtPct(pct: number | null) {
  if (pct === null) return "—";
  const sign = pct > 0 ? "+" : "";
  return `${sign}${pct.toFixed(1)}%`;
}

const SLATE_900 = "#0f172a";
const SLATE_700 = "#334155";
const SLATE_500 = "#64748b";
const SLATE_200 = "#e2e8f0";
const SLATE_50 = "#f8fafc";
const WHITE = "#ffffff";
const EMERALD = "#059669";
const RED = "#f87171";
const INDIGO = "#6366f1";

const s = StyleSheet.create({
  page: {
    fontFamily: "Helvetica",
    fontSize: 9,
    color: SLATE_900,
    padding: 36,
    backgroundColor: WHITE,
  },
  header: { marginBottom: 20 },
  title: { fontSize: 18, fontFamily: "Helvetica-Bold", color: SLATE_900 },
  subtitle: { fontSize: 10, color: SLATE_500, marginTop: 3 },
  meta: { fontSize: 8, color: SLATE_500, marginTop: 2 },
  sectionLabel: {
    fontSize: 7,
    fontFamily: "Helvetica-Bold",
    color: SLATE_500,
    textTransform: "uppercase",
    letterSpacing: 0.8,
    marginBottom: 6,
    marginTop: 16,
  },
  periodRow: { flexDirection: "row", gap: 8 },
  periodCard: {
    flex: 1,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: SLATE_200,
    backgroundColor: SLATE_50,
    padding: 10,
    alignItems: "center",
  },
  periodLabel: { fontSize: 8, color: SLATE_500, marginBottom: 4 },
  periodValue: { fontSize: 13, fontFamily: "Helvetica-Bold", color: SLATE_900 },
  table: { borderWidth: 1, borderColor: SLATE_200, borderRadius: 6, overflow: "hidden", marginTop: 6 },
  tableHead: { flexDirection: "row", backgroundColor: SLATE_50, borderBottomWidth: 1, borderBottomColor: SLATE_200 },
  tableHeadCell: { fontSize: 7, fontFamily: "Helvetica-Bold", color: SLATE_500, padding: "5 8", textTransform: "uppercase", letterSpacing: 0.5 },
  tableRow: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: SLATE_200 },
  tableRowHighlight: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: SLATE_200, backgroundColor: "#eef2ff" },
  tableRowFoot: { flexDirection: "row", backgroundColor: SLATE_50, borderTopWidth: 2, borderTopColor: SLATE_200 },
  cell: { padding: "4 8", fontSize: 8.5 },
  cellRight: { padding: "4 8", fontSize: 8.5, textAlign: "right" },
  bold: { fontFamily: "Helvetica-Bold" },
  muted: { color: SLATE_500 },
  green: { color: EMERALD },
  red: { color: RED },
  accent: { color: INDIGO },
  col1: { width: "18%" },
  col2: { width: "30%" },
  col3: { width: "26%", textAlign: "right" },
  col4: { width: "26%", textAlign: "right" },
});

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
  data: ReportData;
  filterLabel: string;
  exportDate: string;
}

export function ChrisReportPDF({ data, filterLabel, exportDate }: Props) {
  return (
    <Document>
      <Page size="LETTER" style={s.page}>
        <View style={s.header}>
          <Text style={s.title}>Chris Report</Text>
          <Text style={s.subtitle}>{filterLabel}</Text>
          <Text style={s.meta}>Generated {exportDate} · {data.projectCount} project{data.projectCount !== 1 ? "s" : ""}</Text>
        </View>

        <Text style={s.sectionLabel}>Rolling Period Totals</Text>
        <View style={s.periodRow}>
          {[
            { label: "Last 30 Days", value: data.periods.days30 },
            { label: "Last 60 Days", value: data.periods.days60 },
            { label: "Last 90 Days", value: data.periods.days90 },
          ].map(({ label, value }) => (
            <View key={label} style={s.periodCard}>
              <Text style={s.periodLabel}>{label}</Text>
              <Text style={s.periodValue}>{fmt(value)}</Text>
            </View>
          ))}
        </View>

        <Text style={s.sectionLabel}>Weekly Breakdown — Last 12 Weeks</Text>
        <View style={s.table}>
          <View style={s.tableHead}>
            <Text style={[s.tableHeadCell, s.col1]}>Week</Text>
            <Text style={[s.tableHeadCell, s.col2]}>Dates</Text>
            <Text style={[s.tableHeadCell, s.col3]}>Amount</Text>
            <Text style={[s.tableHeadCell, s.col4]}>vs Prior Week</Text>
          </View>
          {data.weeks.map((w) => {
            const pct = w.changePercent;
            const rowStyle = w.weekNumber === 1 ? s.tableRowHighlight : s.tableRow;
            const pctStyle = pct === null ? s.muted : pct > 0 ? s.green : pct < 0 ? s.red : s.muted;
            return (
              <View key={w.weekNumber} style={rowStyle}>
                <Text style={[s.cell, s.col1, w.weekNumber === 1 ? s.accent : {}]}>
                  {w.weekNumber === 1 ? "This Week" : `Week −${w.weekNumber - 1}`}
                </Text>
                <Text style={[s.cell, s.col2, s.muted]}>
                  {fmtShort(w.startDate)} – {fmtShort(w.endDate)}
                </Text>
                <Text style={[s.cellRight, s.col3, s.bold]}>{fmt(w.amount)}</Text>
                <Text style={[s.cellRight, s.col4, pctStyle]}>{fmtPct(pct)}</Text>
              </View>
            );
          })}
          <View style={s.tableRowFoot}>
            <Text style={[s.cell, { width: "48%" }, s.bold]}>
              12-Week Total ({data.projectCount} project{data.projectCount !== 1 ? "s" : ""})
            </Text>
            <Text style={[s.cellRight, s.col3, s.bold]}>{fmt(data.totalAmount)}</Text>
            <Text style={[s.cellRight, s.col4]} />
          </View>
        </View>
      </Page>
    </Document>
  );
}
