import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { cn } from '../cn';
import { tapFeedback } from '../haptics';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
type Size = 'md' | 'lg' | 'xl';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  icon?: ReactNode;
  block?: boolean;
  haptic?: boolean;
}

const variants: Record<Variant, string> = {
  primary: 'bg-accent text-on-accent hover:bg-accent-hover',
  secondary: 'bg-surface-2 text-text border border-border hover:border-muted',
  ghost: 'bg-transparent text-text hover:bg-surface-2',
  danger: 'bg-missed text-on-status hover:opacity-90',
};

// Every size keeps a touch target of at least 48px, as required for live entry.
const sizes: Record<Size, string> = {
  md: 'min-h-12 px-4 text-sm',
  lg: 'min-h-14 px-5 text-base',
  xl: 'min-h-16 px-6 text-lg',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'primary',
    size = 'md',
    icon,
    block,
    haptic = true,
    className,
    children,
    onClick,
    type,
    ...rest
  },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type ?? 'button'}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-[transform,background-color,border-color] duration-100 select-none active:scale-[0.97] disabled:pointer-events-none disabled:opacity-45',
        variants[variant],
        sizes[size],
        block && 'w-full',
        className,
      )}
      onClick={(event) => {
        if (haptic) tapFeedback();
        onClick?.(event);
      }}
      {...rest}
    >
      {icon}
      {children}
    </button>
  );
});

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  children: ReactNode;
}

export function IconButton({ label, className, children, type, ...rest }: IconButtonProps) {
  return (
    <button
      type={type ?? 'button'}
      aria-label={label}
      title={label}
      className={cn(
        'text-muted hover:bg-surface-2 hover:text-text inline-flex size-12 items-center justify-center rounded-xl transition-colors active:scale-95',
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}
