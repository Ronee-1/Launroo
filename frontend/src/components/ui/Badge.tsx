type Tone = 'default' | 'success' | 'warning' | 'critical' | 'info';

const tones: Record<Tone, string> = {
  default: 'bg-slate-100 text-slate-800 border-slate-200',
  success: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  warning: 'bg-amber-100 text-amber-900 border-amber-300',
  critical: 'bg-red-100 text-red-800 border-red-300',
  info: 'bg-sky-100 text-sky-800 border-sky-200',
};

export function Badge({ tone = 'default', children, className = '' }: { tone?: Tone; children: React.ReactNode; className?: string }) {
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${tones[tone]} ${className}`}>
      {children}
    </span>
  );
}
