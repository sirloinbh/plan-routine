import { useRef, useState } from 'react';
import { Link } from 'react-router';

import { BottomTabBar } from './components/layout/bottom-tab-bar';
import { type NavItem, useNavActive } from './components/layout/nav-item';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from './components/ui/sheet';
import { ICON_SIZE, MoreIcon } from './lib/icons';
import { useReturnFocus } from './lib/use-return-focus';
import { cn } from './lib/utils';
import { type NavGroup, navOrder, tabItems } from './nav-order';

// #409 The 13 pages in three groups: Do (the day), Plan and Review. On a phone four tabs stay at the bottom (Today,
// Weekly, 12-week, Records) and "More" opens a bottom sheet with every page under its group, so any page is two taps
// away. The sidebar shows the same Do, Plan and Review headings (the kit NavItem `group`, design-system 1.7.0).

function SheetLink({ item, onNavigate }: { item: NavItem; onNavigate: () => void }) {
  const active = useNavActive(item);
  const Icon = item.icon;
  return (
    <Link
      to={item.to}
      onClick={onNavigate}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'flex min-h-12 items-center gap-3 rounded-md px-3 text-body outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50',
        active && 'bg-accent font-medium',
      )}
    >
      {Icon ? <Icon className={cn(ICON_SIZE.menu, 'shrink-0')} aria-hidden /> : null}
      {item.label}
    </Link>
  );
}

/** The phone's bottom tab bar and the More sheet. Hidden from md (768px), where the sidebar is. */
export function PhoneNav({ groups, others }: { groups: NavGroup[]; others: NavItem[] }) {
  const [open, setOpen] = useState(false);
  const all = navOrder(groups, others);
  // More is the only button in the bar (the tabs are links), and the kit bar gives no ref to it (#550).
  const bar = useRef<HTMLDivElement>(null);
  const moreButton = useRef<HTMLButtonElement>(null);
  const { remember, onCloseAutoFocus } = useReturnFocus(moreButton);
  const openMore = () => {
    moreButton.current = bar.current?.querySelector('button') ?? null;
    if (moreButton.current) remember(moreButton.current);
    setOpen(true);
  };
  const close = () => setOpen(false);
  return (
    <>
      <div ref={bar}>
        <BottomTabBar
          label="Main tabs"
          items={tabItems(all)}
          more={{ onClick: openMore, icon: MoreIcon }}
          className="fixed inset-x-0 bottom-0 z-[var(--z-sticky)] md:hidden"
        />
      </div>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          side="bottom"
          className="max-h-[85dvh] overflow-y-auto"
          onCloseAutoFocus={onCloseAutoFocus}
        >
          <SheetHeader>
            <SheetTitle>All pages</SheetTitle>
            <SheetDescription className="sr-only">Every page, in three groups</SheetDescription>
          </SheetHeader>
          <nav aria-label="All pages" className="flex flex-col gap-4 px-4 pb-6">
            {groups.map((group) => (
              <section key={group.heading} aria-labelledby={`more-${group.heading}`}>
                <h2
                  id={`more-${group.heading}`}
                  className="px-3 pb-1 text-caption font-medium text-muted-foreground"
                >
                  {group.heading}
                </h2>
                <ul>
                  {group.items.map((item) => (
                    <li key={item.to}>
                      <SheetLink item={item} onNavigate={close} />
                    </li>
                  ))}
                </ul>
              </section>
            ))}
            <ul>
              {others.map((item) => (
                <li key={item.to}>
                  <SheetLink item={item} onNavigate={close} />
                </li>
              ))}
            </ul>
          </nav>
        </SheetContent>
      </Sheet>
    </>
  );
}
