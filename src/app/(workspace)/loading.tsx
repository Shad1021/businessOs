export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading">
      <div className="skeleton" style={{ width: 220, height: 26, marginBottom: 8 }} />
      <div className="skeleton" style={{ width: 340, height: 14, marginBottom: 28 }} />
      <div className="skeleton" style={{ height: 86, marginBottom: 20, borderRadius: 10 }} />
      <div className="skeleton" style={{ height: 320, borderRadius: 10 }} />
    </div>
  );
}
