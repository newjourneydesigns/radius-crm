'use client';

import { formatValue } from './campaignHelpers';

export function SubmissionDetail({ data }: { data: Record<string, unknown> | null }) {
  if (!data) return <p className="text-slate-500 text-xs italic">No form data stored.</p>;
  const entries = Object.entries(data).filter(([k, v]) =>
    !k.startsWith('@_') && k !== 'phones' && k !== 'addresses' && v !== null && v !== ''
  );
  if (entries.length === 0) return <p className="text-slate-500 text-xs italic">No readable fields.</p>;
  return (
    <table className="w-full text-xs">
      <tbody className="divide-y divide-zinc-800/60">
        {entries.map(([k, v]) => {
          const formatted = formatValue(v);
          if (!formatted) return null;
          return (
            <tr key={k}>
              <td className="text-slate-500 font-mono w-40 whitespace-nowrap py-1.5 pr-4">{k}</td>
              <td className="break-all text-slate-300 py-1.5">{formatted}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
