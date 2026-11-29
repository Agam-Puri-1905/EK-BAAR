interface ProgressPulseBarProps {
  label: string;
}

export default function ProgressPulseBar({ label }: ProgressPulseBarProps) {
  return (
    <div className="rounded-xl border border-border bg-card-bg p-4 shadow-sm">
      <p className="mb-3 text-sm font-medium text-text">{label}</p>
      <div className="h-2 w-full overflow-hidden rounded-full bg-border/70">
        <div className="progress-pulse h-full w-2/3 rounded-full bg-primary" />
      </div>
    </div>
  );
}
