"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { FileDown, LoaderCircle, Plus, Trash2 } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SelectNative } from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { formatCurrency } from "@/lib/utils";

interface UserOption {
  id: string;
  name: string;
}

interface LineItem {
  description: string;
  amount: string;
}

interface CreatedInvoice {
  id: string;
  invoiceNumber: string;
  amount: number;
}

const today = () => new Date().toISOString().split("T")[0];
const emptyLine = (): LineItem => ({ description: "", amount: "" });

export default function DevFeesPage() {
  const { user, isLoading: authLoading } = useAuth();
  const router = useRouter();
  const { toast } = useToast();

  const [users, setUsers] = useState<UserOption[]>([]);
  const [nextNumber, setNextNumber] = useState("");

  const [projectName, setProjectName] = useState("");
  const [projectAddress, setProjectAddress] = useState("");
  const [vendorName, setVendorName] = useState("Forza Development");
  const [remitTo, setRemitTo] = useState("2180 S 1300 E #240, Salt Lake City, UT 84106");
  const [date, setDate] = useState(today());
  const [approverId, setApproverId] = useState("");
  const [lines, setLines] = useState<LineItem[]>([emptyLine()]);
  const [isSaving, setIsSaving] = useState(false);
  const [created, setCreated] = useState<CreatedInvoice[]>([]);

  const isAdmin = user?.role === "admin";

  useEffect(() => {
    if (!authLoading && user && !isAdmin) router.push("/dashboard");
  }, [authLoading, user, isAdmin, router]);

  const loadNextNumber = () =>
    fetch("/api/invoices/dev-fee")
      .then((r) => r.json())
      .then((d) => setNextNumber(d.formatted ?? ""))
      .catch(() => {});

  useEffect(() => {
    if (!isAdmin) return;
    fetch("/api/auth/users")
      .then((r) => (r.ok ? r.json() : []))
      .then((u: UserOption[]) => setUsers(Array.isArray(u) ? u : []))
      .catch(() => setUsers([]));
    loadNextNumber();
  }, [isAdmin]);

  if (authLoading || !user || !isAdmin) return null;

  const parsedLines = lines.map((l) => ({ description: l.description.trim(), amount: parseFloat(l.amount) }));
  const linesValid = parsedLines.every((l) => l.description && Number.isFinite(l.amount) && l.amount !== 0);
  const total = parsedLines.reduce((s, l) => s + (Number.isFinite(l.amount) ? l.amount : 0), 0);
  const canSubmit = !!projectName.trim() &&!!vendorName.trim() && !!date && linesValid && !isSaving;

  const updateLine = (i: number, patch: Partial<LineItem>) =>
    setLines((prev) => prev.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));

  const handleCreate = async () => {
    setIsSaving(true);
    try {
      const res = await fetch("/api/invoices/dev-fee", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectName: projectName.trim(),
          projectAddress: projectAddress.trim() || undefined,
          vendorName,
          date,
          remitTo: remitTo.trim() || undefined,
          approverId: approverId || undefined,
          lineItems: parsedLines,
        }),
      });
      if (!res.ok) {
        const raw = await res.text().catch(() => "");
        let detail = "";
        try { detail = (JSON.parse(raw) as { error?: string }).error ?? ""; } catch { /* non-JSON body */ }
        throw new Error(`${detail || raw.replace(/<[^>]*>/g, " ").trim().slice(0, 200) || "No response body"} (HTTP ${res.status})`);
      }
      const inv = (await res.json()) as CreatedInvoice;
      setCreated((prev) => [inv, ...prev]);
      toast({ title: "Dev fee invoice created", description: `${inv.invoiceNumber}: ${formatCurrency(inv.amount)}` });
      setProjectName("");
      setProjectAddress("");
      setLines([emptyLine()]);
      loadNextNumber();
    } catch (err) {
      toast({
        title: "Error",
        description: err instanceof Error ? err.message : "Failed to create invoice",
        variant: "destructive",
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="p-8 space-y-6 max-w-3xl">
      <div>
        <h1 className="text-3xl font-bold">Dev Fee Invoices</h1>
        <p className="text-muted-foreground mt-1">
          Generate a one-off dev fee invoice with custom line items. It is created as Submitted and appears in the Invoices tab.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center justify-between">
            <span>New Invoice</span>
            {nextNumber && <span className="text-sm font-normal text-muted-foreground">Next number: {nextNumber}</span>}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label>Project</Label>
              <Input
                placeholder="Project name"
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Project Address (optional)</Label>
              <Input
                placeholder="Address"
                value={projectAddress}
                onChange={(e) => setProjectAddress(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Billed By</Label>
              <Input value={vendorName} onChange={(e) => setVendorName(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Invoice Date</Label>
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
            <div className="space-y-1.5 md:col-span-2">
              <Label>Remit To</Label>
              <Input value={remitTo} onChange={(e) => setRemitTo(e.target.value)} />
            </div>
            <div className="space-y-1.5 md:col-span-2">
              <Label>Approver (optional)</Label>
              <SelectNative
                value={approverId}
                onChange={(e) => setApproverId(e.target.value)}
                options={[
                  { value: "", label: "No approver" },
                  ...users.map((u) => ({ value: u.id, label: u.name })),
                ]}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label>Line Items</Label>
            {lines.map((l, i) => (
              <div key={i} className="flex items-center gap-2">
                <Input
                  placeholder="Description"
                  value={l.description}
                  onChange={(e) => updateLine(i, { description: e.target.value })}
                  className="flex-1"
                />
                <Input
                  type="number"
                  step="0.01"
                  placeholder="Amount"
                  value={l.amount}
                  onChange={(e) => updateLine(i, { amount: e.target.value })}
                  className="w-36 text-right"
                />
                <Button
                  variant="ghost"
                  size="icon"
                  title="Remove line"
                  disabled={lines.length === 1}
                  onClick={() => setLines((prev) => prev.filter((_, idx) => idx !== i))}
                >
                  <Trash2 className="h-4 w-4 text-destructive" />
                </Button>
              </div>
            ))}
            <div className="flex items-center justify-between pt-1">
              <Button variant="outline" size="sm" onClick={() => setLines((prev) => [...prev, emptyLine()])} className="gap-1.5">
                <Plus className="h-3.5 w-3.5" />
                Add line
              </Button>
              <p className="text-sm">
                Total: <span className="font-semibold tabular-nums">{formatCurrency(total)}</span>
              </p>
            </div>
          </div>

          <div className="flex justify-end">
            <Button onClick={handleCreate} disabled={!canSubmit} className="gap-2">
              {isSaving && <LoaderCircle className="h-4 w-4 animate-spin" />}
              Create Invoice
            </Button>
          </div>
        </CardContent>
      </Card>

      {created.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Created This Session</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {created.map((inv) => (
              <div key={inv.id} className="flex items-center justify-between text-sm border-b border-border/50 pb-2 last:border-0 last:pb-0">
                <span className="font-medium">{inv.invoiceNumber}</span>
                <span className="tabular-nums">{formatCurrency(inv.amount)}</span>
                <a
                  href={`/api/invoices/dev-fee/${inv.id}/pdf`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-primary hover:underline"
                >
                  <FileDown className="h-4 w-4" />
                  PDF
                </a>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
