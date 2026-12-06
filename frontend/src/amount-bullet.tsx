import { cn } from './lib/utils';

// #412 An amount against its target as a bullet bar: the bar is what was recorded, the line across the track is the
// target. The track runs to the larger of the two plus a margin, so going past the target shows as a bar that crosses
// the line. The numbers are in the text beside it ("120 of 140 pages"); the bar only repeats them and is hidden from
// screen readers.

export function AmountBullet({ total, target }: { total: number; target: number }) {
  const scale = Math.max(total, target, 1) * 1.12;
  const bar = Math.min(100, (total / scale) * 100);
  const line = Math.min(100, (target / scale) * 100);
  return (
    <div aria-hidden data-slot="amount-bullet" className="relative h-4 w-full rounded-sm bg-muted">
      <div
        className={cn('absolute top-1/2 h-2 -translate-y-1/2 rounded-sm bg-primary')}
        style={{ width: `${bar}%` }}
      />
      <div
        className="absolute inset-y-0 w-0.5 bg-foreground"
        style={{ left: `calc(${line}% - 1px)` }}
        data-slot="amount-target"
      />
    </div>
  );
}
