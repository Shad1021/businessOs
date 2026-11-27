import Link from 'next/link';
const features = [
  ['AI customer support','Manage WhatsApp and website conversations in one inbox.'],
  ['CRM & follow-ups','Organize leads, customers, sales stages and reminders.'],
  ['Business documents','Create quotations, invoices, receipts and letters.'],
  ['Document intelligence','Upload PDFs to summarize and extract useful data.'],
  ['Business analytics','Turn sales and operational data into clear reports.'],
  ['AI business assistant','Ask questions and trigger permitted workflows.'],
];
export default function Home() {
  return <main className="min-h-screen px-6 py-16 md:px-12"><div className="mx-auto max-w-6xl">
    <div className="mb-16 flex items-center justify-between"><div className="text-xl font-bold tracking-tight">business<span className="text-emerald-700">OS</span></div><Link className="rounded-full border border-slate-300 px-5 py-2 text-sm" href="/login">Sign in</Link></div>
    <section className="max-w-3xl"><p className="mb-5 text-sm font-semibold uppercase tracking-[.2em] text-emerald-700">Your business, intelligently connected</p><h1 className="text-5xl font-semibold leading-tight tracking-tight md:text-7xl">Less busywork.<br/>More business.</h1><p className="mt-6 max-w-xl text-lg leading-8 text-slate-600">One AI-powered workspace for customer conversations, sales, documents and business reporting.</p><div className="mt-8 flex gap-3"><Link href="/login" className="rounded-full bg-emerald-800 px-6 py-3 font-medium text-white">Open workspace</Link><a href="#features" className="rounded-full border border-slate-300 px-6 py-3 font-medium">Explore features</a></div></section>
    <section id="features" className="mt-24 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{features.map(([title,desc])=><article key={title} className="rounded-2xl border border-slate-200 bg-white p-6"><h2 className="text-lg font-semibold">{title}</h2><p className="mt-3 text-sm leading-6 text-slate-600">{desc}</p></article>)}</section>
    <footer className="mt-20 border-t border-slate-200 pt-6 text-sm text-slate-500">Business OS · Product foundation</footer>
  </div></main>;
}
