import { type MouseEvent, useRef, useState } from 'react';

import { Button } from './components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from './components/ui/dialog';
import { Input } from './components/ui/input';
import { Label } from './components/ui/label';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from './components/ui/sheet';
import { useReturnFocus } from './lib/use-return-focus';
import { blockName, cellAt, cellLabel, centre, subGoalNumber } from './mandalart-cells';

// The main goal is the strongest, the sub-goals (in block 4 and as the centre of each other block) are marked.
const cellStyle = (block: number, position: number) =>
  block === centre && position === centre
    ? 'bg-foreground text-background font-semibold'
    : block === centre || position === centre
      ? 'bg-muted text-foreground font-semibold'
      : 'bg-background text-foreground';

// The overview shows as many lines as the square cell holds (its content width is also its height), so a long text keeps
// its start and ends with an ellipsis; "Zoom in" shows all of it (#580).
const fittingLines =
  'line-clamp-1 @min-[32px]:line-clamp-2 @min-[53px]:line-clamp-3 @min-[70px]:line-clamp-4';

function Block({
  cells,
  block,
  large = false,
  onPick,
}: {
  cells: string[][];
  block: number;
  large?: boolean;
  /** #415 When set, a cell is a button that opens it for editing. */
  onPick?: (block: number, position: number, event: MouseEvent<HTMLElement>) => void;
}) {
  return (
    <ol
      aria-label={blockName(cells, block)}
      className="grid grid-cols-3 gap-px overflow-hidden rounded-md border bg-border"
    >
      {(cells[block] ?? []).map((text, position) => (
        <li
          key={position}
          aria-label={cellLabel(cells, block, position)}
          className={`flex aspect-square items-center justify-center overflow-hidden text-center wrap-anywhere ${
            large
              ? 'p-2 text-body'
              : '@container p-0.5 text-caption leading-4 sm:p-1 sm:leading-tight'
          } ${cellStyle(block, position)}`}
        >
          {onPick ? (
            <button
              type="button"
              aria-label={`Edit ${cellLabel(cells, block, position)}`}
              onClick={(event) => onPick(block, position, event)}
              className="flex size-full min-h-0 items-center justify-center text-center focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              <span aria-hidden className={fittingLines}>
                {text}
              </span>
            </button>
          ) : (
            <span aria-hidden className={large ? '' : fittingLines}>
              {text}
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}

/** The read-only 9x9 grid as 3x3 blocks. Each block has a button that opens it enlarged, for a phone-sized screen. */
export function MandalartGrid({
  cells,
  onCellChange,
}: {
  cells: string[][];
  /** #415 Makes the cells editable in a bottom sheet (the editor's preview). */
  onCellChange?: (block: number, position: number, value: string) => void;
}) {
  const [zoomed, setZoomed] = useState<number | null>(null);
  const [picked, setPicked] = useState<{ block: number; position: number } | null>(null);
  // Both open by state, so the button that opened them is remembered here (#550).
  const grid = useRef<HTMLDivElement>(null);
  const { remember, onCloseAutoFocus } = useReturnFocus(grid);
  return (
    <>
      <div
        ref={grid}
        tabIndex={-1}
        className="mx-auto grid w-full max-w-3xl grid-cols-3 gap-2 outline-none"
        data-testid="mandalart-grid"
      >
        {cells.map((_, block) => (
          <div key={block} className="flex flex-col gap-1">
            <Block
              cells={cells}
              block={block}
              {...(onCellChange && {
                onPick: (b: number, p: number, event: MouseEvent<HTMLElement>) => {
                  remember(event);
                  setPicked({ block: b, position: p });
                },
              })}
            />
            <button
              type="button"
              aria-label={`Zoom in on ${blockName(cells, block)}`}
              onClick={(event) => {
                remember(event);
                setZoomed(block);
              }}
              className="min-h-8 rounded-md px-1 text-caption text-muted-foreground underline-offset-2 hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none pointer-coarse:min-h-11"
            >
              Zoom in
            </button>
          </div>
        ))}
      </div>
      <Dialog open={zoomed !== null} onOpenChange={(open) => !open && setZoomed(null)}>
        <DialogContent onCloseAutoFocus={onCloseAutoFocus}>
          {zoomed !== null && (
            <>
              <DialogHeader>
                <DialogTitle>{blockName(cells, zoomed)}</DialogTitle>
                <DialogDescription>
                  Block {zoomed + 1} of 9, enlarged. Close it to see the whole grid.
                </DialogDescription>
              </DialogHeader>
              <Block cells={cells} block={zoomed} large />
            </>
          )}
        </DialogContent>
      </Dialog>
      {onCellChange && (
        <CellSheet
          cells={cells}
          picked={picked}
          onPick={setPicked}
          onCellChange={onCellChange}
          onCloseAutoFocus={onCloseAutoFocus}
        />
      )}
    </>
  );
}

// The centre of an outer block shows its sub-goal, so typing there changes the sub-goal in block 4.
const owner = (block: number, position: number) =>
  block !== centre && position === centre
    ? { block: centre, position: block }
    : { block, position };

/** #415 One cell in a bottom sheet: its whole text, a field, and Previous or Next through the nine cells of the block. */
function CellSheet({
  cells,
  picked,
  onPick,
  onCellChange,
  onCloseAutoFocus,
}: {
  cells: string[][];
  picked: { block: number; position: number } | null;
  onPick: (cell: { block: number; position: number } | null) => void;
  onCellChange: (block: number, position: number, value: string) => void;
  onCloseAutoFocus: (event: Event) => void;
}) {
  // Kept while the sheet closes, so it does not flash empty.
  const at = picked ?? { block: centre, position: centre };
  const target = owner(at.block, at.position);
  const go = (step: number) => onPick({ block: at.block, position: at.position + step });
  const label =
    target.block === centre && target.position === centre
      ? 'Main goal'
      : target.block === centre
        ? `Sub-goal ${subGoalNumber(target.position)}`
        : `Action ${subGoalNumber(target.position)} of sub-goal ${subGoalNumber(target.block)}`;
  return (
    <Sheet open={picked !== null} onOpenChange={(open) => !open && onPick(null)}>
      <SheetContent side="bottom" className="p-4" onCloseAutoFocus={onCloseAutoFocus}>
        <SheetHeader className="p-0">
          <SheetTitle>{blockName(cells, at.block)}</SheetTitle>
          <SheetDescription>Cell {at.position + 1} of 9 in this block.</SheetDescription>
        </SheetHeader>
        <p className="min-h-6 text-body wrap-anywhere" data-testid="cell-full-text">
          {cellAt(cells, at.block, at.position) || 'Empty'}
        </p>
        <div className="flex flex-col gap-2">
          <Label htmlFor="mandalart-sheet-cell">{label}</Label>
          <Input
            id="mandalart-sheet-cell"
            value={cellAt(cells, target.block, target.position)}
            maxLength={100}
            onChange={(event) => onCellChange(target.block, target.position, event.target.value)}
          />
        </div>
        <div className="flex justify-between gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={at.position === 0}
            onClick={() => go(-1)}
          >
            Previous cell
          </Button>
          <Button type="button" disabled={at.position === 8} onClick={() => go(1)}>
            Next cell
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
