export function Table({ head, children }: { head: string[]; children: React.ReactNode }) {
  return (
    <div className="overflow-hidden rounded-card border border-border bg-white">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-border bg-bg">
          <tr>
            {head.map((h) => (
              <th key={h} className="px-4 py-3 font-medium text-muted">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export function EmptyRow({ span, label }: { span: number; label: string }) {
  return (
    <tr>
      <td colSpan={span} className="px-4 py-10 text-center text-muted">
        {label}
      </td>
    </tr>
  );
}
