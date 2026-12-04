import Link from "next/link";

export function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="auth-shell">
      <aside className="auth-aside">
        <Link href="/" className="row" style={{ color: "inherit", textDecoration: "none" }}><span className="brand-mark">b</span><span className="brand-word">business<span>OS</span></span></Link>
        <div>
          <h2>Run your business. Don&apos;t chase it.</h2>
          <p>Less chasing. More control. Better business. Your customers, sales and money working together in one place.</p>
        </div>
        <small style={{ color: "rgba(232,235,241,.5)" }}>© {new Date().getFullYear()} Business OS</small>
      </aside>
      <main className="auth-main"><div className="auth-card">{children}</div></main>
    </div>
  );
}
