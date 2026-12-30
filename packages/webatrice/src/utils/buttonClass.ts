import { cx } from './cx';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'quiet';
export type ButtonSize = 'sm' | 'md' | 'lg';

const buttonBase =
  [
    'inline-flex items-center justify-center gap-2 whitespace-nowrap font-medium',
    'transition-colors focus-visible:outline-solid focus-visible:outline-2',
    'focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed',
    'disabled:opacity-45 rounded-ui',
  ].join(' ');
const buttonVariant: Record<ButtonVariant, string> = {
  primary: 'bg-accent text-on-accent hover:bg-accent-hover',
  secondary: 'border border-border-strong text-text-primary hover:bg-bg-elevated hover:border-accent/60',
  ghost: 'text-accent hover:bg-accent/10',
  quiet: 'text-text-secondary hover:bg-bg-elevated hover:text-text-primary',
  danger: 'border border-danger/50 text-danger hover:bg-danger/10',
};
const buttonSize: Record<ButtonSize, string> = {
  sm: 'h-7 px-2.5 text-[12px]',
  md: 'h-9 px-3.5 text-[13px]',
  lg: 'h-11 px-5 text-[14px]',
};

export function buttonClass({ variant = 'secondary', size = 'md', className }: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
}): string {
  return cx(buttonBase, buttonVariant[variant], buttonSize[size], className);
}
