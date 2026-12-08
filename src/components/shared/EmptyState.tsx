import Link from "next/link";

interface EmptyStateProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: { label: string; href: string };
}

export default function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="card-outline flex flex-col items-center justify-center px-6 py-16 text-center">
      <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-rose text-majorelle">
        {icon}
      </div>
      <h3 className="display-3 mb-2">{title}</h3>
      <p className="mb-6 max-w-sm text-ink-soft">{description}</p>
      {action && (
        <Link href={action.href} className="btn btn-outline">
          {action.label}
        </Link>
      )}
    </div>
  );
}
