import Link from "next/link";
import { getSession } from "@/lib/auth/session";

const features = [
  ["Customers & sales", "Every enquiry becomes a customer record with its history, quotations and follow-ups — nothing lives only in someone's memory."],
  ["Money & documents", "Quotations become invoices, payments become receipts, and you always know who still owes you."],
  ["Customer conversations", "WhatsApp and website chats in one shared inbox, linked to the customer and the sale they lead to."],
  ["Know your business", "Cash collected, money owed, expenses and the leads that need attention — today, not at month end."],
  ["AI that does the work", "Ask “which invoices are overdue?” or “draft a quotation for John” — it uses your real records and asks before saving anything."],
  ["Built for East Africa", "UGX first, mobile money and WhatsApp at the centre, simple language, and light enough for a phone browser."],
];

export default async function Home() {
  const session = await getSession();
  return (
    <main>
      <header className="public-header">
        <Link href="/" className="brand"><span className="brand-mark">b</span><span className="brand-word">business<span>OS</span></span></Link>
        <nav className="row">{session ? <Link className="btn btn-primary" href="/dashboard">Open workspace</Link> : <><Link className="btn btn-ghost" href="/login">Sign in</Link><Link className="btn btn-primary" href="/register">Get started</Link></>}</nav>
      </header>
      <section className="landing-hero">
        <p className="overline">For growing service businesses in Uganda and East Africa</p>
        <h1>Run your business. Don&apos;t chase it.</h1>
        <p>Your customers, sales, payments and daily operations — finally working together. From the first WhatsApp enquiry to the final receipt, in one place.</p>
        <div className="row"><Link className="btn btn-primary" style={{ height: 42, padding: "0 20px" }} href={session ? "/dashboard" : "/register"}>{session ? "Open workspace" : "Create your workspace"}</Link><a className="btn" style={{ height: 42 }} href="#features">See what&apos;s included</a></div>
      </section>
      <section id="features" className="feature-grid">
        {features.map(([t, d]) => <article key={t}><h2>{t}</h2><p>{d}</p></article>)}
      </section>
      <footer className="public-header small muted" style={{ borderTop: "1px solid var(--border)" }}><span>© {new Date().getFullYear()} Business OS</span><Link href="/login">Sign in</Link></footer>
    </main>
  );
}
