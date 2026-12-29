import type { ReactNode } from 'react';

interface StaffHeaderProps {
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
}

export function StaffHeader({ title, subtitle, actions }: StaffHeaderProps) {
  return (
    <header className="flex shrink-0 flex-wrap items-center gap-3 px-5 pb-3 pt-4">
      <div className="flex min-w-0 flex-col">
        <h1 className="font-display text-[20px] font-semibold leading-tight text-text-primary">{title}</h1>
        {subtitle && <div className="text-[12px] tabular-nums text-text-muted">{subtitle}</div>}
      </div>
      {actions && <div className="ml-auto flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
