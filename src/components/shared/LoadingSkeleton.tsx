export function CardSkeleton() {
  return (
    <div aria-hidden="true">
      <div className="skeleton aspect-[4/3] rounded-2xl" />
      <div className="space-y-2 pt-3">
        <div className="skeleton h-3 w-1/2" />
        <div className="skeleton h-4 w-4/5" />
        <div className="skeleton h-4 w-1/3" />
      </div>
    </div>
  );
}

export function RowSkeleton() {
  return (
    <div className="flex items-center gap-4 p-5" aria-hidden="true">
      <div className="skeleton h-16 w-16 shrink-0 rounded-2xl" />
      <div className="flex-1 space-y-2">
        <div className="skeleton h-4 w-1/2" />
        <div className="skeleton h-3 w-1/3" />
      </div>
      <div className="skeleton h-6 w-20 rounded-full" />
    </div>
  );
}

export function TextSkeleton({ lines = 3 }: { lines?: number }) {
  return (
    <div className="space-y-2" aria-hidden="true">
      {Array.from({ length: lines }).map((_, i) => (
        <div key={i} className="skeleton h-3" style={{ width: `${80 - i * 10}%` }} />
      ))}
    </div>
  );
}
