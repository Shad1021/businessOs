import { PERIODS } from "@/lib/services/analytics";
import { FilterForm } from "@/components/ui/filter-form";

export function PeriodPicker({ period, from, to }: { period: string; from?: string; to?: string }) {
  return (
    <FilterForm className="row">
      <select name="period" className="select" style={{ width: "auto" }} defaultValue={period} aria-label="Reporting period">
        {Object.entries(PERIODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
      {period === "custom" && <>
        <input type="date" name="from" className="input" style={{ width: "auto" }} defaultValue={from} aria-label="From" required />
        <input type="date" name="to" className="input" style={{ width: "auto" }} defaultValue={to} aria-label="To" required />
        <button className="btn btn-sm">Apply</button>
      </>}
    </FilterForm>
  );
}
