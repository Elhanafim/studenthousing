import { completionLabel, completionColor } from "@/lib/utils/listing";

export default function ListingCompletionBar({ score }: { score: number }) {
  const color = completionColor(score);
  const label = completionLabel(score);

  return (
    <div className="w-full">
      <div className="flex justify-between items-center mb-1">
        <span className="text-[10px] font-bold text-ink-soft uppercase tracking-wider">
          Complétude
        </span>
        <span
          className={`text-[10px] font-black ${
            score >= 70 ? "text-mint" : score >= 40 ? "text-warning" : "text-danger"
          }`}
        >
          {score}% — {label}
        </span>
      </div>
      <div className="h-1.5 bg-cloud rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-500 ${color}`}
          style={{ width: `${score}%` }}
        />
      </div>
    </div>
  );
}
