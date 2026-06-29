type AlertTone = 'info' | 'success' | 'warning' | 'error';

const tones: Record<AlertTone, string> = {
  info: 'bg-sky-50 border-sky-300 text-sky-900',
  success: 'bg-emerald-50 border-emerald-300 text-emerald-900',
  warning: 'bg-amber-50 border-amber-400 text-amber-950',
  error: 'bg-red-50 border-red-400 text-red-950',
};

export function Alert({ tone = 'info', title, children, blink, className = '' }: { tone?: AlertTone; title?: string; children: React.ReactNode; blink?: boolean; className?: string }) {
  return (
    <div className={`rounded-lg border-2 px-4 py-3 ${tones[tone]} ${blink ? 'alert-critical-blink' : ''} ${className}`}>
      {title && <p className="font-bold mb-1">{title}</p>}
      <div className="text-sm">{children}</div>
    </div>
  );
}
