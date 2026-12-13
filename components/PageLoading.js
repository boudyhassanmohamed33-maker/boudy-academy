// Shown at once while the next page is being prepared, so a tap never looks frozen.
export default function PageLoading() {
  return (
    <div className="pageload" role="status" aria-live="polite">
      <span className="pl-bar" aria-hidden="true" />
      <div className="pl-wrap" aria-hidden="true">
        <span className="pl-line w40" />
        <span className="pl-line w70" />
        <span className="pl-card" />
        <span className="pl-card" />
      </div>
      <span className="sr">Loading… جارٍ التحميل…</span>
    </div>
  );
}
