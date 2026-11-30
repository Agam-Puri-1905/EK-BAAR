import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  motion,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useSpring,
  type Variants,
} from 'framer-motion';
import { useAuth } from '../context/AuthContext';
import LanguageToggle from '../components/LanguageToggle';
import UserMenu from '../components/UserMenu';
import ShoeboxSort from '../components/landing/ShoeboxSort';

const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];

/** Fade-and-rise used for content entering the viewport. Disabled under reduced motion. */
function Reveal({
  children,
  delay = 0,
  className = '',
}: {
  children: ReactNode;
  delay?: number;
  className?: string;
}) {
  const reduceMotion = useReducedMotion();
  if (reduceMotion) return <div className={className}>{children}</div>;
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.3 }}
      transition={{ duration: 0.4, ease: EASE_OUT, delay }}
    >
      {children}
    </motion.div>
  );
}

function Eyebrow({ children, tone = 'dark' }: { children: ReactNode; tone?: 'dark' | 'light' }) {
  return (
    <p
      className={`flex items-center gap-2.5 text-xs font-semibold uppercase tracking-[0.16em] ${
        tone === 'dark' ? 'text-accent-text' : 'text-accent'
      }`}
    >
      <span aria-hidden="true" className="h-px w-6 bg-current" />
      {children}
    </p>
  );
}

function SiteHeader() {
  const { t } = useTranslation();
  const { scrollY } = useScroll();
  const [scrolled, setScrolled] = useState(false);
  useMotionValueEvent(scrollY, 'change', (y) => setScrolled(y > 12));

  return (
    <header
      className={`sticky top-0 z-30 transition-[background-color,border-color] duration-200 ${
        scrolled
          ? 'border-b border-border bg-bg/90 backdrop-blur-md'
          : 'border-b border-transparent bg-transparent'
      }`}
    >
      <div className="mx-auto flex max-w-page items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link to="/" className="flex min-h-[44px] items-center gap-2.5" aria-label="Ek Baar">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-sm font-semibold text-white">
            एक
          </span>
          <span className="hidden text-lg font-semibold tracking-tight text-primary min-[400px]:inline">
            {t('app.name')}
          </span>
        </Link>

        <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
          <a
            href="#how"
            className="rounded-lg px-3 py-2 text-sm font-medium text-text hover:text-primary"
          >
            {t('landing.navHow')}
          </a>
          <a
            href="#privacy"
            className="rounded-lg px-3 py-2 text-sm font-medium text-text hover:text-primary"
          >
            {t('landing.navPrivacy')}
          </a>
        </nav>

        <div className="flex items-center gap-2">
          <LanguageToggle />
          <UserMenu />
          <Link
            to="/start"
            className="hidden min-h-[44px] items-center rounded-lg bg-primary px-4 text-sm font-medium text-white transition-colors duration-150 hover:bg-ink lg:inline-flex"
          >
            {t('landing.navStart')}
          </Link>
        </div>
      </div>
    </header>
  );
}

function Hero() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const reduceMotion = useReducedMotion();
  const line2 = t('landing.heroLine2');
  const splitAt = line2.lastIndexOf(' ') + 1;
  const line2Head = line2.slice(0, splitAt);
  const line2Last = line2.slice(splitAt);

  const container: Variants = {
    hidden: {},
    show: { transition: { staggerChildren: reduceMotion ? 0 : 0.08 } },
  };
  const item: Variants = reduceMotion
    ? { hidden: { opacity: 1 }, show: { opacity: 1 } }
    : {
        hidden: { opacity: 0, y: 16 },
        show: { opacity: 1, y: 0, transition: { duration: 0.45, ease: EASE_OUT } },
      };

  return (
    <section className="relative overflow-hidden">
      {/* Ledger-paper ruling: a quiet nod to passbooks, not decoration for its own sake. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-60 [background-image:repeating-linear-gradient(to_bottom,transparent_0,transparent_31px,rgba(30,58,95,0.06)_31px,rgba(30,58,95,0.06)_32px)] [mask-image:linear-gradient(to_bottom,black,transparent_85%)]"
      />
      <div className="relative mx-auto grid max-w-page items-center gap-12 px-4 pb-20 pt-10 sm:px-6 md:pt-16 lg:grid-cols-[1.1fr_1fr] lg:gap-16 lg:pb-28">
        <motion.div variants={container} initial="hidden" animate="show">
          <motion.div variants={item}>
            <Eyebrow>{t('landing.eyebrow')}</Eyebrow>
          </motion.div>
          <motion.h1
            variants={item}
            className="mt-5 text-[2.6rem] font-semibold leading-[1.04] tracking-[-0.025em] text-ink sm:text-6xl lg:text-[4.25rem]"
          >
            {t('landing.heroLine1')}
            <br />
            <span className="text-primary">
              {line2Head}
              {/* Underline only the last word, so it stays in place however the line wraps. */}
              <span className="relative inline-block whitespace-nowrap">
                {line2Last}
                <motion.span
                  aria-hidden="true"
                  className="absolute -bottom-1 left-0 h-[5px] w-full origin-left rounded-full bg-accent"
                  initial={reduceMotion ? false : { scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: 0.5, ease: EASE_OUT, delay: 0.5 }}
                />
              </span>
            </span>
          </motion.h1>
          <motion.p variants={item} className="mt-7 max-w-xl text-lg leading-relaxed text-text">
            {t('landing.heroBody')}
          </motion.p>
          <motion.div variants={item} className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Link
              to="/start"
              className="group inline-flex min-h-[52px] items-center justify-center gap-2 rounded-xl bg-primary px-6 text-base font-semibold text-white shadow-[0_10px_24px_-12px_rgba(30,58,95,0.7)] transition-colors duration-150 hover:bg-ink"
            >
              {t('landing.ctaStart')}
              <span
                aria-hidden="true"
                className="transition-transform duration-200 group-hover:translate-x-1"
              >
                →
              </span>
            </Link>
            {user ? (
              <Link
                to="/profile#cases"
                className="inline-flex min-h-[52px] items-center justify-center rounded-xl border border-primary/30 px-6 text-base font-medium text-primary transition-colors duration-150 hover:border-primary hover:bg-primary/5"
              >
                {t('landing.ctaMyCases')}
              </Link>
            ) : (
              <a
                href="#how"
                className="inline-flex min-h-[52px] items-center justify-center rounded-xl border border-primary/30 px-6 text-base font-medium text-primary transition-colors duration-150 hover:border-primary hover:bg-primary/5"
              >
                {t('landing.ctaHow')}
              </a>
            )}
          </motion.div>
          <motion.ul
            variants={item}
            className="mt-8 flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted"
          >
            {[t('landing.heroMeta1'), t('landing.heroMeta2'), t('landing.heroMeta3')].map((m) => (
              <li key={m} className="flex items-center gap-2">
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-accent" />
                {m}
              </li>
            ))}
          </motion.ul>
        </motion.div>

        <ShoeboxSort />
      </div>
    </section>
  );
}

function Problem() {
  const { t } = useTranslation();
  const stats = [
    {
      value: t('landing.stat1Value'),
      label: t('landing.stat1Label'),
      source: t('landing.stat1Source'),
    },
    {
      value: t('landing.stat2Value'),
      label: t('landing.stat2Label'),
      source: t('landing.stat2Source'),
    },
  ];
  return (
    <section className="bg-ink text-white" aria-labelledby="problem-title">
      <div className="mx-auto grid max-w-page gap-12 px-4 py-20 sm:px-6 lg:grid-cols-2 lg:gap-20 lg:py-28">
        <Reveal className="lg:col-span-2">
          <img
            src="/papers-1600.webp"
            srcSet="/papers-800.webp 800w, /papers-1600.webp 1600w"
            sizes="(min-width: 1200px) 1152px, 100vw"
            width={1600}
            height={1067}
            loading="lazy"
            decoding="async"
            alt={t('landing.papersAlt')}
            className="aspect-[3/2] w-full rounded-2xl object-cover object-right sm:aspect-[21/9]"
          />
        </Reveal>
        <Reveal>
          <Eyebrow tone="light">{t('landing.problemEyebrow')}</Eyebrow>
          <h2
            id="problem-title"
            className="mt-5 text-3xl font-semibold leading-tight tracking-tight sm:text-4xl"
          >
            {t('landing.problemTitle')}
          </h2>
          <p className="mt-6 max-w-lg text-lg leading-relaxed text-white/80">
            {t('landing.problemBody')}
          </p>
        </Reveal>
        <div className="space-y-10 lg:pt-10">
          {stats.map((s, i) => (
            <Reveal key={s.value} delay={i * 0.1} className="border-l-2 border-accent pl-6">
              <p className="text-4xl font-semibold tracking-tight text-white sm:text-5xl">
                {s.value}
              </p>
              <p className="mt-2 max-w-md text-base leading-relaxed text-white/85">{s.label}</p>
              <p className="mt-2 text-xs text-white/60">{s.source}</p>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

function HowItWorks() {
  const { t } = useTranslation();
  const reduceMotion = useReducedMotion();
  const listRef = useRef<HTMLOListElement>(null);
  const { scrollYProgress } = useScroll({ target: listRef, offset: ['start 75%', 'end 60%'] });
  const progress = useSpring(scrollYProgress, { stiffness: 120, damping: 30, restDelta: 0.001 });
  const steps = [1, 2, 3, 4, 5] as const;

  return (
    <section id="how" className="scroll-mt-20" aria-labelledby="how-title">
      <div className="mx-auto grid max-w-page gap-12 px-4 py-20 sm:px-6 lg:grid-cols-[0.9fr_1.1fr] lg:gap-20 lg:py-28">
        <div className="lg:sticky lg:top-28 lg:self-start">
          <Reveal>
            <Eyebrow>{t('landing.howEyebrow')}</Eyebrow>
            <h2
              id="how-title"
              className="mt-5 text-3xl font-semibold leading-tight tracking-tight text-ink sm:text-4xl"
            >
              {t('landing.howTitle')}
            </h2>
            <p className="mt-5 max-w-md text-lg leading-relaxed text-muted">
              {t('landing.howBody')}
            </p>
          </Reveal>
        </div>

        <ol ref={listRef} className="relative space-y-10 pl-14">
          {/* The rail fills as you read down the steps: it shows how far through the journey you are. */}
          <span
            aria-hidden="true"
            className="absolute bottom-3 left-[19px] top-3 w-0.5 rounded-full bg-border"
          />
          <motion.span
            aria-hidden="true"
            className="absolute bottom-3 left-[19px] top-3 w-0.5 origin-top rounded-full bg-accent"
            style={{ scaleY: reduceMotion ? 1 : progress }}
          />
          {steps.map((n, i) => (
            <li key={n} className="relative">
              <Reveal delay={i * 0.04}>
                <span className="absolute -left-14 top-0 flex h-10 w-10 items-center justify-center rounded-full border border-border bg-card-bg text-sm font-semibold text-primary shadow-sm">
                  {String(n).padStart(2, '0')}
                </span>
                <h3 className="pt-1.5 text-xl font-semibold text-ink">
                  {t(`landing.steps.s${n}Title`)}
                </h3>
                <p className="mt-2 max-w-lg text-base leading-relaxed text-muted">
                  {t(`landing.steps.s${n}Body`)}
                </p>
              </Reveal>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function Clock() {
  const { t } = useTranslation();
  const reduceMotion = useReducedMotion();
  const DAY = 9;
  return (
    <section className="bg-paper" aria-labelledby="clock-title">
      <div className="mx-auto grid max-w-page items-center gap-12 px-4 py-20 sm:px-6 lg:grid-cols-2 lg:gap-20 lg:py-28">
        <Reveal>
          <Eyebrow>{t('landing.clockEyebrow')}</Eyebrow>
          <h2
            id="clock-title"
            className="mt-5 text-3xl font-semibold leading-tight tracking-tight text-ink sm:text-4xl"
          >
            {t('landing.clockTitle')}
          </h2>
          <p className="mt-5 max-w-lg text-lg leading-relaxed text-text">
            {t('landing.clockBody')}
          </p>
          <p className="mt-4 text-xs text-muted">{t('landing.clockSource')}</p>
        </Reveal>

        <Reveal delay={0.1}>
          <div className="rounded-2xl border border-border bg-card-bg p-6 shadow-[0_24px_48px_-28px_rgba(20,40,63,0.4)]">
            <div className="flex items-start justify-between gap-4">
              <p className="text-sm font-semibold text-ink">{t('landing.clockCardTitle')}</p>
              <span className="rounded-full border border-success/30 bg-success/10 px-2.5 py-0.5 text-xs font-semibold text-success-text">
                {t('tracker.status.submitted')}
              </span>
            </div>
            <p className="mt-5 text-4xl font-semibold tracking-tight text-primary">
              {t('landing.clockDay', { day: DAY })}
            </p>
            {/* 15 segments, one per day: the filled ones show days used, so the deadline is visible at a glance. */}
            <div
              className="mt-5 grid grid-cols-[repeat(15,minmax(0,1fr))] gap-1"
              role="img"
              aria-label={t('landing.clockDay', { day: DAY })}
            >
              {Array.from({ length: 15 }, (_, i) => (
                <motion.span
                  key={i}
                  className={`h-3 origin-bottom rounded-sm ${i < DAY ? 'bg-primary' : 'bg-border'}`}
                  initial={reduceMotion ? false : { scaleY: 0.2, opacity: 0.3 }}
                  whileInView={{ scaleY: 1, opacity: 1 }}
                  viewport={{ once: true }}
                  transition={{
                    duration: 0.25,
                    delay: reduceMotion ? 0 : 0.2 + i * 0.04,
                    ease: 'easeOut',
                  }}
                />
              ))}
            </div>
            <p className="mt-5 border-t border-border pt-4 text-sm leading-relaxed text-muted">
              {t('landing.clockNext')}
            </p>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

const PRIVACY_ICONS: Record<string, ReactNode> = {
  p1: <path d="M5 11h14v9H5zM8 11V8a4 4 0 018 0v3" />,
  p2: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 8v4l2.5 2.5" />
    </>
  ),
  p3: <path d="M5 7h14M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />,
  p4: <path d="M7 4h7l4 4v12H7zM14 4v4h4M10 13h5M10 17h3" />,
};

function Privacy() {
  const { t } = useTranslation();
  const items = ['p1', 'p2', 'p3', 'p4'] as const;
  return (
    <section id="privacy" className="scroll-mt-20" aria-labelledby="privacy-title">
      <div className="mx-auto max-w-page px-4 py-20 sm:px-6 lg:py-28">
        <Reveal className="max-w-2xl">
          <Eyebrow>{t('landing.privacyEyebrow')}</Eyebrow>
          <h2
            id="privacy-title"
            className="mt-5 text-3xl font-semibold leading-tight tracking-tight text-ink sm:text-4xl"
          >
            {t('landing.privacyTitle')}
          </h2>
        </Reveal>
        <ul className="mt-12 grid gap-px overflow-hidden rounded-2xl border border-border bg-border sm:grid-cols-2">
          {items.map((k, i) => (
            <li key={k} className="bg-card-bg">
              <Reveal delay={i * 0.06} className="h-full p-6 sm:p-8">
                <svg
                  viewBox="0 0 24 24"
                  className="h-7 w-7 text-primary"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  {PRIVACY_ICONS[k]}
                </svg>
                <h3 className="mt-4 text-lg font-semibold text-ink">
                  {t(`landing.privacy.${k}Title`)}
                </h3>
                <p className="mt-1.5 text-base leading-relaxed text-muted">
                  {t(`landing.privacy.${k}Body`)}
                </p>
              </Reveal>
            </li>
          ))}
        </ul>
        <p className="mt-6 max-w-3xl text-sm leading-relaxed text-muted">{t('app.disclaimer')}</p>
      </div>
    </section>
  );
}

function Who() {
  const { t } = useTranslation();
  const people = [
    { title: t('landing.who.familyTitle'), body: t('landing.who.familyBody') },
    { title: t('landing.who.helperTitle'), body: t('landing.who.helperBody') },
  ];
  return (
    <section className="border-t border-border" aria-labelledby="who-title">
      <div className="mx-auto grid max-w-page gap-12 px-4 py-20 sm:px-6 lg:grid-cols-[0.9fr_1.1fr] lg:gap-20 lg:py-28">
        <Reveal>
          <Eyebrow>{t('landing.whoEyebrow')}</Eyebrow>
          <h2
            id="who-title"
            className="mt-5 text-3xl font-semibold leading-tight tracking-tight text-ink sm:text-4xl"
          >
            {t('landing.whoTitle')}
          </h2>
        </Reveal>
        <div className="grid gap-4 sm:grid-cols-2">
          {people.map((p, i) => (
            <Reveal
              key={p.title}
              delay={i * 0.08}
              className="rounded-2xl border border-border bg-card-bg p-6"
            >
              <h3 className="text-lg font-semibold text-ink">{p.title}</h3>
              <p className="mt-2 text-base leading-relaxed text-muted">{p.body}</p>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

function FinalCta() {
  const { t } = useTranslation();
  const { user } = useAuth();
  return (
    <section className="px-4 pb-16 sm:px-6" aria-labelledby="final-title">
      <Reveal className="mx-auto max-w-page overflow-hidden rounded-[2rem] bg-primary px-6 py-14 text-center text-white sm:px-12 sm:py-20">
        <h2
          id="final-title"
          className="mx-auto max-w-2xl text-3xl font-semibold leading-tight tracking-tight sm:text-4xl"
        >
          {t('landing.finalTitle')}
        </h2>
        <p className="mx-auto mt-4 max-w-xl text-lg text-white/85">{t('landing.finalBody')}</p>
        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Link
            to="/start"
            className="inline-flex min-h-[52px] items-center justify-center rounded-xl bg-white px-7 text-base font-semibold text-primary transition-colors duration-150 hover:bg-paper"
          >
            {t('landing.ctaStart')}
          </Link>
          {!user && (
            <Link
              to="/auth"
              className="inline-flex min-h-[48px] items-center px-4 text-base font-medium text-white underline-offset-4 hover:underline"
            >
              {t('landing.finalSignIn')}
            </Link>
          )}
        </div>
      </Reveal>
    </section>
  );
}

export default function Landing() {
  const { t, i18n } = useTranslation();

  useEffect(() => {
    document.title = `${t('app.name')} · ${t('app.tagline')}`;
    document.documentElement.lang = i18n.language?.startsWith('hi') ? 'hi' : 'en';
  }, [t, i18n.language]);

  return (
    <div className="min-h-screen bg-bg text-text">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-white"
      >
        {t('landing.skip')}
      </a>
      <SiteHeader />
      <main id="main">
        <Hero />
        <Problem />
        <HowItWorks />
        <Clock />
        <Privacy />
        <Who />
        <FinalCta />
      </main>
      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-page flex-col gap-2 px-4 py-8 text-sm text-muted sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p className="flex items-center gap-2">
            <span className="flex h-6 w-6 items-center justify-center rounded-md bg-primary text-[10px] font-semibold text-white">
              एक
            </span>
            {t('app.name')} · {t('app.tagline')}
          </p>
          <p>{t('landing.footerNote')}</p>
        </div>
      </footer>
    </div>
  );
}
