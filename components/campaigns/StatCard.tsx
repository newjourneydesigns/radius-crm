'use client';

export function StatCard({
  label,
  value,
  accent = 'text-white',
  onClick,
  active = false,
}: {
  label: string;
  value: string | number | null;
  accent?: string;
  onClick?: () => void;
  active?: boolean;
}) {
  const body = (
    <>
      <p className="text-xs text-slate-400 uppercase tracking-wide">{label}</p>
      <p className={`text-2xl sm:text-3xl font-bold mt-1 ${accent}`}>{value ?? '—'}</p>
    </>
  );
  const base = 'rounded-xl border bg-zinc-900/40 px-4 py-3 sm:px-5 sm:py-4 transition-colors';
  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-pressed={active}
        className={`${base} w-full text-left cursor-pointer hover:bg-zinc-800/50 focus:outline-none focus:ring-1 focus:ring-indigo-500 active:scale-[0.99] ${
          active ? 'border-indigo-500/60 ring-1 ring-indigo-500/40' : 'border-zinc-800 hover:border-zinc-600'
        }`}
      >
        {body}
      </button>
    );
  }
  return <div className={`${base} border-zinc-800`}>{body}</div>;
}
