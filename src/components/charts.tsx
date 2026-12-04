import { formatMoney } from "@/lib/format";

/** Paired column chart rendered with CSS (no client JS). Values come straight from the database. */
export function ColumnChart({ data, aLabel, bLabel, currency }: { data: { label: string; a: number; b?: number }[]; aLabel: string; bLabel?: string; currency?: string }) {
  const max = Math.max(1, ...data.flatMap((d) => [d.a, d.b ?? 0]));
  const fmt = (v: number) => (currency ? formatMoney(v, currency) : v.toLocaleString());
  return (
    <figure style={{ margin: 0 }}>
      <div className="legend"><span><i />{aLabel}</span>{bLabel && <span><i className="ink" />{bLabel}</span>}</div>
      <div className="column-chart" role="img" aria-label={`${aLabel}${bLabel ? ` and ${bLabel}` : ""} by period`}>
        {data.map((d) => (
          <div className="col" key={d.label}>
            <div className="bars">
              <div className="bar" style={{ height: `${(d.a / max) * 100}%` }} title={`${d.label} · ${aLabel}: ${fmt(d.a)}`} />
              {d.b !== undefined && <div className="bar ink" style={{ height: `${(d.b / max) * 100}%` }} title={`${d.label} · ${bLabel}: ${fmt(d.b)}`} />}
            </div>
            <small>{d.label}</small>
          </div>
        ))}
      </div>
      <table className="sr-only"><caption>{aLabel}{bLabel ? ` and ${bLabel}` : ""}</caption><tbody>{data.map((d) => <tr key={d.label}><th>{d.label}</th><td>{fmt(d.a)}</td>{d.b !== undefined && <td>{fmt(d.b)}</td>}</tr>)}</tbody></table>
    </figure>
  );
}

export function BarList({ items, currency, ink }: { items: { label: string; value: number; note?: string }[]; currency?: string; ink?: boolean }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <div className="bar-chart">
      {items.map((i) => (
        <div className="bar-row" key={i.label}>
          <span title={i.label} style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{i.label}</span>
          <div className="bar-track"><div className={`bar-fill${ink ? " ink" : ""}`} style={{ width: `${(i.value / max) * 100}%` }} /></div>
          <span className="num small">{currency ? formatMoney(i.value, currency) : i.value.toLocaleString()}{i.note ? <span className="subtle"> {i.note}</span> : null}</span>
        </div>
      ))}
    </div>
  );
}
