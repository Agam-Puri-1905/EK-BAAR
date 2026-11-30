import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AnimatePresence, motion, useInView, useReducedMotion } from 'framer-motion';

type Route = 'nominee' | 'survivor' | 'simplified' | 'checklist';

interface Paper {
  id: 'passbook' | 'joint' | 'fd' | 'policy' | 'lpg';
  last4: string;
  route: Route;
  /** Where the paper sits in the messy pile before sorting. */
  pile: { x: number; y: number; rotate: number };
}

// Fictional, masked specimen data: it illustrates the product and is never a real account.
const PAPERS: Paper[] = [
  { id: 'passbook', last4: '4821', route: 'nominee', pile: { x: 14, y: 132, rotate: -7 } },
  { id: 'joint', last4: '1907', route: 'survivor', pile: { x: -10, y: 104, rotate: 5 } },
  { id: 'fd', last4: '6630', route: 'simplified', pile: { x: 22, y: 160, rotate: 11 } },
  { id: 'policy', last4: '2245', route: 'nominee', pile: { x: -16, y: 150, rotate: -3 } },
  { id: 'lpg', last4: '3318', route: 'checklist', pile: { x: 4, y: 120, rotate: 8 } },
];

const ROUTE_STYLE: Record<Route, string> = {
  nominee: 'bg-success/10 text-success-text border-success/30',
  survivor: 'bg-primary/10 text-primary border-primary/25',
  simplified: 'bg-accent/15 text-accent-text border-accent/35',
  checklist: 'bg-border/50 text-muted border-border',
};

const ROW_HEIGHT = 66;
const ROW_GAP = 10;
const LIST_TOP = 44;

function PaperIcon({ id }: { id: Paper['id'] }) {
  const common = {
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.6,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
      {id === 'policy' ? (
        <path {...common} d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6l7-3z" />
      ) : id === 'lpg' ? (
        <path
          {...common}
          d="M9 3h6M10 3v2.5a5 5 0 00-3 4.5v8a3 3 0 003 3h4a3 3 0 003-3v-8a5 5 0 00-3-4.5V3"
        />
      ) : id === 'fd' ? (
        <>
          <rect {...common} x="4" y="4" width="16" height="16" rx="2" />
          <path {...common} d="M8 9h8M8 13h5M8 17h3" />
        </>
      ) : (
        <>
          <path {...common} d="M4 6a2 2 0 012-2h12v16H6a2 2 0 01-2-2V6z" />
          <path {...common} d="M8 4v16M11 9h5M11 13h4" />
        </>
      )}
    </svg>
  );
}

/**
 * Hero illustration. A loose pile of papers settles into an ordered claim map, each with its
 * route. The motion is the product explained in two seconds, so it runs once (no loop) and is
 * shown already sorted when the visitor prefers reduced motion.
 */
export default function ShoeboxSort() {
  const { t } = useTranslation();
  const reduceMotion = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.4 });
  const [sorted, setSorted] = useState(false);

  useEffect(() => {
    if (reduceMotion) {
      setSorted(true);
      return;
    }
    if (!inView) return;
    const timer = window.setTimeout(() => setSorted(true), 900);
    return () => window.clearTimeout(timer);
  }, [inView, reduceMotion]);

  const height = LIST_TOP + PAPERS.length * (ROW_HEIGHT + ROW_GAP) + 8;

  return (
    <figure className="relative mx-auto w-full max-w-[26rem]">
      <div
        ref={ref}
        data-testid="shoebox"
        data-sorted={sorted}
        className="relative rounded-[1.75rem] border border-border bg-paper p-4 shadow-[0_30px_60px_-30px_rgba(20,40,63,0.45)]"
        style={{ height: height + 32 }}
      >
        <div className="relative" style={{ height }}>
          <div className="absolute inset-x-1 top-0 flex h-8 items-center justify-between">
            <AnimatePresence mode="wait" initial={false}>
              <motion.p
                key={sorted ? 'map' : 'pile'}
                initial={reduceMotion ? false : { opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.2 }}
                className="text-xs font-semibold uppercase tracking-[0.14em] text-ink/70"
              >
                {sorted ? t('landing.demoMap') : t('landing.demoPile')}
              </motion.p>
            </AnimatePresence>
            <motion.span
              initial={false}
              animate={{ opacity: sorted ? 1 : 0 }}
              transition={{ duration: 0.25, delay: sorted && !reduceMotion ? 0.9 : 0 }}
              className="rounded-full bg-primary px-2.5 py-0.5 text-xs font-medium text-white"
            >
              {t('landing.demoFound', { count: PAPERS.length })}
            </motion.span>
          </div>

          {PAPERS.map((paper, i) => {
            const target = sorted
              ? { x: 0, y: LIST_TOP + i * (ROW_HEIGHT + ROW_GAP), rotate: 0 }
              : paper.pile;
            return (
              <motion.div
                key={paper.id}
                initial={false}
                animate={target}
                transition={
                  reduceMotion
                    ? { duration: 0 }
                    : { type: 'spring', stiffness: 170, damping: 22, delay: sorted ? i * 0.09 : 0 }
                }
                className="absolute inset-x-0 top-0 flex items-center gap-3 rounded-xl border border-border bg-card-bg px-3.5 shadow-[0_6px_14px_-8px_rgba(20,40,63,0.35)]"
                style={{ height: ROW_HEIGHT, zIndex: sorted ? 1 : PAPERS.length - i }}
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/5 text-primary">
                  <PaperIcon id={paper.id} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-ink">
                    {t(`landing.demoItems.${paper.id}`)}
                  </span>
                  <span className="block font-mono text-xs tracking-wider text-muted">
                    •••• {paper.last4}
                  </span>
                </span>
                <motion.span
                  initial={false}
                  animate={{ opacity: sorted ? 1 : 0, x: sorted ? 0 : 6 }}
                  transition={{
                    duration: reduceMotion ? 0 : 0.22,
                    delay: sorted && !reduceMotion ? 0.55 + i * 0.09 : 0,
                  }}
                  className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${ROUTE_STYLE[paper.route]}`}
                >
                  {t(`landing.routes.${paper.route}`)}
                </motion.span>
              </motion.div>
            );
          })}
        </div>
      </div>
      <figcaption className="mt-3 text-center text-xs text-muted">
        {t('landing.demoCaption')}
      </figcaption>
    </figure>
  );
}
