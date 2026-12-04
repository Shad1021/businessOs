import Link from "next/link";
import { Fragment } from "react";

/** Tiny, safe Markdown subset renderer: paragraphs, lists, tables, bold, code and internal links. No HTML is ever injected. */
function inline(text: string, key: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\((\/[^)\s]*)\)|(?<![\w/])\/dashboard\/[\w\-/?=&]+)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const t = m[0];
    const k = `${key}-${i++}`;
    if (t.startsWith("**")) out.push(<strong key={k}>{t.slice(2, -2)}</strong>);
    else if (t.startsWith("`")) out.push(<code key={k}>{t.slice(1, -1)}</code>);
    else if (t.startsWith("[")) out.push(<Link key={k} href={m[2]}>{t.slice(1, t.indexOf("]"))}</Link>);
    else out.push(<Link key={k} href={t}>{t}</Link>);
    last = m.index + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function Markdown({ text }: { text: string }) {
  const blocks: React.ReactNode[] = [];
  const lines = text.replace(/\r/g, "").split("\n");
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    if (/^\s*\|.*\|\s*$/.test(line)) {
      const rows: string[][] = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) {
        if (!/^\s*\|[\s:|-]+\|\s*$/.test(lines[i])) rows.push(lines[i].trim().slice(1, -1).split("|").map((c) => c.trim()));
        i++;
      }
      blocks.push(<table key={`t${i}`}><tbody>{rows.map((r, ri) => <tr key={ri}>{r.map((c, ci) => (ri === 0 ? <th key={ci}>{inline(c, `${i}-${ri}-${ci}`)}</th> : <td key={ci}>{inline(c, `${i}-${ri}-${ci}`)}</td>))}</tr>)}</tbody></table>);
      continue;
    }
    if (/^\s*([-*]|\d+\.)\s+/.test(line)) {
      const ordered = /^\s*\d+\./.test(line);
      const items: string[] = [];
      while (i < lines.length && /^\s*([-*]|\d+\.)\s+/.test(lines[i])) { items.push(lines[i].replace(/^\s*([-*]|\d+\.)\s+/, "")); i++; }
      const List = ordered ? "ol" : "ul";
      blocks.push(<List key={`l${i}`}>{items.map((it, n) => <li key={n}>{inline(it, `${i}-${n}`)}</li>)}</List>);
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^\s*([-*]|\d+\.)\s+/.test(lines[i]) && !/^\s*\|.*\|\s*$/.test(lines[i])) { para.push(lines[i].replace(/^#+\s*/, "")); i++; }
    blocks.push(<p key={`p${i}`}>{para.map((p, n) => <Fragment key={n}>{n > 0 && <br />}{inline(p, `${i}-${n}`)}</Fragment>)}</p>);
  }
  return <div className="md">{blocks}</div>;
}
