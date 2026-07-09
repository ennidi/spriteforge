export function StatusNote({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-md border border-forge-line bg-[#0b1018] p-4 text-sm leading-6 text-forge-muted">
      {children}
    </div>
  );
}
