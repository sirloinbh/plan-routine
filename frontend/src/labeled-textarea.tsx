import { Label } from './components/ui/label';
import { Textarea } from './components/ui/textarea';

// It wraps the kit Textarea with a label and a character count. No maxLength
// attribute: the browser would silently cut pasted text, so the count warns and the server rejects.
export function LabeledTextarea({
  id,
  label,
  value,
  rows,
  limit,
  readOnly,
  invalid = false,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  rows: number;
  limit: number;
  readOnly: boolean;
  invalid?: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor={id} className="min-w-0 leading-normal wrap-anywhere">
          {label}
        </Label>
        <span
          className={
            value.length > limit
              ? 'text-caption text-destructive'
              : 'text-caption text-muted-foreground'
          }
        >
          {value.length}/{limit}
        </span>
      </div>
      <Textarea
        id={id}
        rows={rows}
        readOnly={readOnly}
        aria-invalid={invalid || undefined}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}
