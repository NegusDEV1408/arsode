export function StatCard({ label, value, accent }: { label: string; value: string; accent?: string }) {
  return (
    <div className="rounded-card border border-border bg-white p-5">
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-2 font-mono text-2xl font-bold" style={{ color: accent ?? '#0F172A' }}>
        {value}
      </p>
    </div>
  );
}
