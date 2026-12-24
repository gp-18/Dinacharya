"use client";

import { type FormEvent, useState } from "react";

import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { toast } from "@/components/ui/toast";
import { useApplyIpo } from "@/lib/api/ipos";
import { minLots, type Summary } from "@/lib/ipo";
import { rupees } from "@/lib/money";

/** Mark an IPO as applied for: how many lots, at the IPO price. */
export function ApplyDialog({ ipo, onClose }: { ipo: Summary | null; onClose: () => void }) {
  return (
    <Dialog open={ipo !== null} onClose={onClose} title={ipo ? `Applied for ${ipo.name}` : ""}>
      {ipo && <ApplyForm key={ipo.name} ipo={ipo} onDone={onClose} />}
    </Dialog>
  );
}

function ApplyForm({ ipo, onDone }: { ipo: Summary; onDone: () => void }) {
  const apply = useApplyIpo();
  const least = minLots(ipo);
  const [lots, setLots] = useState(least);
  const lot = ipo.lot ?? 0;
  const amount = ipo.high * lot * lots;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    apply.mutate(
      { ipo_name: ipo.name, lots },
      {
        onSuccess: () => {
          toast(`Saved · we’ll remind you about the UPI mandate and the allotment`);
          onDone();
        },
        onError: (error) => toast(error.message, "error"),
      },
    );
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Field label="Lots you bid for">
        <input
          className="field"
          type="number"
          inputMode="numeric"
          min={least}
          max={500}
          value={lots}
          onChange={(e) => setLots(Math.max(least, Math.min(500, Math.round(Number(e.target.value) || least))))}
          required
        />
      </Field>
      <p className="text-sm text-ink-2">
        {lots} {lots === 1 ? "lot" : "lots"} × {lot.toLocaleString("en-IN")} shares at {rupees(ipo.high)} ={" "}
        <b className="font-semibold text-ink">{rupees(amount)}</b> blocked in your bank until the allotment
        {ipo.segment === "SME" ? ". SME bids start at 2 lots." : "."}
      </p>
      <div className="flex justify-end gap-2">
        <button type="button" className="btn btn-ghost" onClick={onDone}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={apply.isPending}>
          {apply.isPending ? "Saving…" : "Save"}
        </button>
      </div>
    </form>
  );
}
