import { ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { toggleValue } from '@/lib/workloadQuery';

export interface MultiSelectProps {
  /** Plural and lower case, e.g. "clusters". */
  noun: string;
  options: string[];
  selected: string[];
  onChange: (selected: string[]) => void;
}

/** A compact filter that takes several values; the menu stays open while picking. */
export function MultiSelect({ noun, options, selected, onChange }: MultiSelectProps) {
  const text = selected.length === 0 ? `All ${noun}` : selected.length === 1 ? selected[0] : `${selected.length} ${noun}`;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" className="max-w-[14rem] gap-1.5 text-[12px] font-normal" aria-label={`Filter ${noun}: ${text}`}>
          <span className="truncate">{text}</span>
          <ChevronDown className="opacity-50" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-80">
        <DropdownMenuItem
          disabled={selected.length === 0}
          onSelect={(e) => {
            e.preventDefault();
            onChange([]);
          }}
          className="text-[12px]"
        >
          All {noun}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {options.map((value) => (
          <DropdownMenuCheckboxItem
            key={value}
            checked={selected.includes(value)}
            onSelect={(e) => e.preventDefault()}
            onCheckedChange={() => onChange(toggleValue(selected, value))}
            className="font-mono text-[12px]"
          >
            {value}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
