import { useId, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './select';

export type SelectFieldOption<T extends string | number> = T | { value: T; label: ReactNode };

/**
 * A compact labelled dropdown on the themed Select, for toolbars and filters.
 * Items are keyed by position, so any value works, including '' (which Radix reserves).
 */
export function SelectField<T extends string | number>({
  label,
  value,
  options,
  onChange,
  mono = false,
  placeholder,
  className,
  triggerClassName,
}: {
  label: ReactNode;
  value: T;
  options: ReadonlyArray<SelectFieldOption<T>>;
  onChange: (value: T) => void;
  mono?: boolean;
  placeholder?: string;
  className?: string;
  triggerClassName?: string;
}) {
  const labelId = useId();
  const items = options.map((o) => (typeof o === 'object' ? o : { value: o, label: o === '' ? '(unnamed)' : String(o) }));
  const selected = items.findIndex((o) => o.value === value);
  return (
    <div className={cn('flex min-w-0 items-center gap-1.5 text-[12px] text-subtle', className)}>
      <span id={labelId} className="shrink-0">
        {label}
      </span>
      <Select
        value={selected >= 0 ? String(selected) : ''}
        onValueChange={(v) => {
          const item = items[Number(v)];
          if (item) onChange(item.value);
        }}
      >
        <SelectTrigger
          aria-labelledby={labelId}
          className={cn('h-7 w-auto min-w-0 max-w-[14rem] gap-1.5 px-2 text-[12px] text-foreground', mono && 'font-mono', triggerClassName)}
        >
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {items.map((o, i) => (
            <SelectItem key={i} value={String(i)} className={cn('text-[12px]', mono && 'font-mono')}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
