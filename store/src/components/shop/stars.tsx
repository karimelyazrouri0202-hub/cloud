import { Star } from 'lucide-react';
import { cn } from '@/lib/utils';

/** Five stars filled up to `rating` (4.5 fills half of the fifth one), in the reading direction. Size = the font size. */
export function Stars({ rating, label, className }: { rating: number; label: string; className?: string }) {
  const row = (filled: boolean) => (
    <span className="flex gap-[0.1em]">
      {Array.from({ length: 5 }, (_, i) => (
        <Star key={i} className={cn('size-[1em] shrink-0', filled ? 'fill-amber-400 text-amber-400' : 'fill-zinc-200 text-zinc-200')} />
      ))}
    </span>
  );
  return (
    <span role="img" aria-label={label} className={cn('relative inline-flex', className)}>
      {row(false)}
      <span style={{ width: `${(rating / 5) * 100}%` }} className="absolute inset-y-0 start-0 overflow-hidden">
        {row(true)}
      </span>
    </span>
  );
}
