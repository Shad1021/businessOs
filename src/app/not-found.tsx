import Link from "next/link";

export const metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <main className="auth-main" style={{ minHeight: "100vh" }}>
      <div className="auth-card" style={{ textAlign: "center" }}>
        <p className="overline">404</p>
        <h1>Page not found</h1>
        <p className="muted">The page you are looking for does not exist, or you do not have access to it.</p>
        <Link className="btn btn-primary" href="/dashboard">Go to dashboard</Link>
      </div>
    </main>
  );
}
