'use client';

import { useState, useRef, useEffect, useLayoutEffect, useCallback } from 'react';
import Link from 'next/link';
import { ArrowRight, CheckCircle, ChevronDown, ExternalLink, Linkedin, Menu, X } from 'lucide-react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useForm } from '@formspree/react';
import { Button } from '@/components/ui/Button';
import { Section, SectionHeading, Card } from '@/components/ui/Section';
import {
  PRICING,
  priceLabel,
  AUDIT_CREDIT_DAYS,
  DELIVERY,
  deliveryLabel,
} from '@/lib/pricing';
import { SEF_CASE_PUBLISHED } from '@/lib/flags';
import { AdaptiveStage } from '@/components/home/AdaptiveStage';
import { HeroFeed } from '@/components/home/HeroFeed';
import { scrollToId, useScrollReveal } from '@/lib/motion';
import { LiveUnits } from '@/components/home/LiveUnits';
import { BANNER_ORIGIN } from '@/lib/bmw-banners';

/**
 * x-code.studio — homepage
 *
 * One promise: manual ad production becomes an automated pipeline,
 * and the team can run it without me. Everything below is a tier
 * of that promise.
 *
 * Copy rules for this file:
 *   - Sentence case headings. The terminal motif is the hero and
 *     the boot sequence only.
 *   - Every price on this page must have a real destination. If
 *     something cannot be bought yet it says so and collects an
 *     email instead.
 *   - Colour, type and spacing come from tokens in globals.css.
 *     No raw hex.
 */

/**
 * useLayoutEffect on the client, useEffect on the server.
 *
 * The animation setup must run before paint to avoid the flash, but
 * Next.js server-renders this component and React warns that
 * useLayoutEffect does nothing on the server. This is the same guard
 * GSAP's own useGSAP hook uses.
 */
const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

// ─── Business facts. Update in one place. ────────────────────────
const BUSINESS = {
  kvk: null as string | null,   // set once registered, e.g. '12345678'
  btw: null as string | null,   // set once issued, e.g. 'NL001234567B01'
  email: 'hello@x-code.studio',
  city: 'Amsterdam, NL',
};


// ═════════════════════════════════════════════════════════════════
// ANIMATED LOGO
// ═════════════════════════════════════════════════════════════════
function AnimatedLogo({ size = 28 }: { size?: number }) {
  const h = size * (1029 / 1235);
  return (
    <svg width={size} height={h} viewBox="0 0 1235 1029" fill="none" aria-hidden="true">
      <path d="M218.067 1029L726.89 512.587L218.067 0H0.000162074L504.997 506.849V518.325L0.000162074 1029H218.067Z" fill="currentColor" />
      <path d="M1016.93 1029L508.11 512.587L1016.93 0H1235L730.003 506.849V518.325L1235 1029H1016.93Z" fill="var(--color-neon)" />
    </svg>
  );
}

/** The wordmark. One definition so the nav and footer can never drift apart. */
function Wordmark() {
  return (
    <span className="flex items-center gap-3 text-fg">
      <AnimatedLogo size={24} />
      <span className="terminal text-h3 font-bold">x-code.studio</span>
    </span>
  );
}

// ═════════════════════════════════════════════════════════════════
// BOOT SEQUENCE
// Four lines, skippable, once per session, and skipped entirely
// under prefers-reduced-motion. It is personality, not a toll gate.
// ═════════════════════════════════════════════════════════════════
const BOOT_LINES = [
  { text: 'x-code.studio · ad-tech production tooling', cls: 'dim' },
  { text: 'loading: automation · DCO · GSAP ............ ok', cls: '' },
  { text: 'operator: Javier Garcia Diez, Amsterdam NL', cls: 'accent' },
  { text: 'ready.', cls: '' },
];

function BootSequence({ onComplete }: { onComplete: () => void }) {
  const bootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!bootRef.current) return;
    const lines = bootRef.current.querySelectorAll('.boot-line');
    const tl = gsap.timeline({
      onComplete: () => {
        gsap.to(bootRef.current, { opacity: 0, duration: 0.35, delay: 0.2, onComplete });
      },
    });
    lines.forEach((line, i) => tl.to(line, { opacity: 1, duration: 0.02 }, i * 0.14));
    return () => { tl.kill(); };
  }, [onComplete]);

  return (
    <div ref={bootRef} className="boot-screen" role="status" aria-label="Loading">
      <div className="mx-auto w-full max-w-3xl">
        {BOOT_LINES.map((line, i) => (
          <div key={i} className={`boot-line ${line.cls}`}>{line.text}</div>
        ))}
        <button
          onClick={onComplete}
          className="mt-8 text-label uppercase tracking-label text-fg-subtle hover:text-neon"
        >
          Skip
        </button>
      </div>
    </div>
  );
}

// ═════════════════════════════════════════════════════════════════
// COST ESTIMATOR
//
// Two rewrites now, and the second was wrong in a more interesting
// way than the first.
//
// Version one compared 2 hours per asset against 0.1 and produced a
// 95% saving, which no buyer believes. Version two billed the
// pipeline build as real work and assumed automation removed 75% of
// per-asset handling. That landed near 65%, but it still claimed the
// saving comes from making each asset cheaper.
//
// Against a production hub it does not. Per-asset handling is
// already cheap there, and a buyer comparing their own blended rate
// against an 85 euro default concludes the model was built to
// flatter. The saving comes from not making the asset twice.
// Correction rounds are paid for in full every time, and almost
// nobody counts them.
//
// So the model prices rounds. Guardrails do not touch the first
// pass. They remove a share of the rework, they cost a one-off
// build, and below roughly two rounds per campaign they do not pay
// back inside a single campaign. The calculator says so out loud,
// because the buyer who checks the maths is the one worth having.
// ═════════════════════════════════════════════════════════════════

/** One-off build: feed validation, text-fit rules, naming checks. */
const GUARDRAIL_SETUP_HOURS = 16;
/** What one correction round costs, as a share of the first pass. */
const REWORK_SHARE = 0.35;
/** The share of rework guardrails catch before the work goes out. */
const ROUND_REDUCTION = 0.6;
/** Rounds never reach zero. Someone always changes their mind. */
const MIN_ROUNDS = 1;

const euros = (n: number) => `\u20ac${Math.round(n).toLocaleString('en-GB')}`;

function CostEstimator() {
  const [perMarket, setPerMarket] = useState(20);
  const [markets, setMarkets] = useState(5);
  const [rounds, setRounds] = useState(3);
  const [hoursPerAsset, setHoursPerAsset] = useState(1);
  const [rate, setRate] = useState(55);

  const firstPass = perMarket * markets * hoursPerAsset * rate;
  // The floor can never add a round the buyer says they do not have.
  // Without the outer min, setting rounds to 0 made the guarded path
  // assume 1 and reported the "after" cost as HIGHER than today's,
  // which reads as a broken calculator and destroys the credibility
  // the honest model was built for.
  const guardedRounds = Math.min(
    rounds,
    Math.max(MIN_ROUNDS, rounds * (1 - ROUND_REDUCTION)),
  );

  const manualCost = firstPass * (1 + rounds * REWORK_SHARE);
  const steadyCost = firstPass * (1 + guardedRounds * REWORK_SHARE);
  const firstCampaignCost = steadyCost + GUARDRAIL_SETUP_HOURS * rate;

  const saving = Math.max(0, manualCost - steadyCost);
  const percent = manualCost > 0 ? Math.round((saving / manualCost) * 100) : 0;
  const paysBackFirstTime = manualCost > firstCampaignCost;

  const fill = (v: number, min: number, max: number) => {
    const pct = ((v - min) / (max - min)) * 100;
    return `linear-gradient(to right, var(--color-neon) ${pct}%, var(--color-line-strong) ${pct}%)`;
  };

  const sliders = [
    { id: 'perMarket', label: 'Assets per market', value: perMarket, set: setPerMarket, min: 5, max: 100, step: 1, suffix: '' },
    { id: 'markets', label: 'Markets', value: markets, set: setMarkets, min: 1, max: 40, step: 1, suffix: '' },
    { id: 'rounds', label: 'Correction rounds per campaign', value: rounds, set: setRounds, min: 0, max: 6, step: 1, suffix: '' },
    { id: 'hours', label: 'Hours per asset, first pass', value: hoursPerAsset, set: setHoursPerAsset, min: 0.25, max: 4, step: 0.25, suffix: 'hrs' },
    { id: 'rate', label: 'Your blended hourly rate', value: rate, set: setRate, min: 25, max: 150, step: 5, suffix: '\u20ac/hr' },
  ];

  return (
    <div className="grid gap-10 md:grid-cols-2">
      <div>
        <p className="text-body text-fg-muted">
          Move the sliders. The saving is not a cheaper asset, it is an asset you
          do not build twice.
        </p>

        <dl className="mt-8 space-y-4 border-t border-line pt-6" aria-live="polite">
          <div className="flex justify-between gap-4 text-small">
            <dt className="text-fg-subtle">As it runs now</dt>
            <dd className="text-fg">{euros(manualCost)}</dd>
          </div>
          <div className="flex justify-between gap-4 text-small">
            <dt className="text-fg-subtle">With guardrails, first campaign</dt>
            <dd className="text-fg">{euros(firstCampaignCost)}</dd>
          </div>
          <div className="flex justify-between gap-4 text-small">
            <dt className="text-fg-subtle">Every campaign after that</dt>
            <dd className="text-fg">{euros(steadyCost)}</dd>
          </div>
        </dl>

        <p className="mt-6 text-small text-fg-subtle">
          Assumes one correction round costs {Math.round(REWORK_SHARE * 100)}% of a
          first pass, that guardrails catch {Math.round(ROUND_REDUCTION * 100)}% of
          the rework rather than all of it, that no campaign gets below one round,
          and a one-off build of {GUARDRAIL_SETUP_HOURS} hours at your own rate.
          The first pass costs the same either way, because resizing is not where
          the money goes.
        </p>

        {!paysBackFirstTime && (
          <p className="mt-4 text-small text-fg-muted">
            At this number of rounds the build does not pay for itself in the
            first campaign. It pays from the second onward, because the build is
            one-off. If your campaigns genuinely run at one clean round, you do
            not need guardrails and I would tell you so.
          </p>
        )}
      </div>

      <Card highlighted>
        <div className="space-y-7">
          {sliders.map((s) => (
            <div key={s.id}>
              <label
                htmlFor={s.id}
                className="mb-3 block text-label uppercase tracking-label text-fg-subtle"
              >
                {s.label}
              </label>
              <input
                id={s.id}
                type="range"
                min={s.min}
                max={s.max}
                step={s.step}
                value={s.value}
                onChange={(e) => s.set(Number(e.target.value))}
                style={{ background: fill(s.value, s.min, s.max) }}
              />
              <output htmlFor={s.id} className="mt-3 block text-right text-h3 text-fg">
                {s.value} <span className="text-small text-fg-subtle">{s.suffix}</span>
              </output>
            </div>
          ))}

          <div className="border-t border-line pt-6" aria-live="polite">
            <p className="text-label uppercase tracking-label text-fg-subtle">
              Saved per campaign, once the guardrails exist
            </p>
            <p className="mt-2 text-display font-bold text-neon neon-glow-strong">
              {euros(saving)}
            </p>
            <p className="mt-2 text-small text-fg-muted">
              {saving > 0
                ? `${percent}% of what the same campaign costs you now.`
                : 'Nothing, at one round. The rework is where the money is.'}
            </p>
            <Button href="#toolbox" size="md" className="mt-6 w-full">
              See what fixes this <ArrowRight size={16} aria-hidden="true" />
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}

// ═════════════════════════════════════════════════════════════════
// DATA
// ═════════════════════════════════════════════════════════════════
/**
 * Entry points by situation, shown above the priced tiers.
 *
 * Three, mapped onto real offerings, and none of them invented to
 * fill a grid: the versioning problem goes to the system build, the
 * deadline problem to the sprint, the "we cannot name it" problem to
 * the audit. The audit fee credits against a build, so route three
 * feeds the other two rather than competing with them.
 *
 * No "something else" route. A route nobody fits in is worse than
 * three that some people do, and the contact form is two sections
 * further down for everyone else.
 */
const ROUTES = [
  {
    id: 'system',
    who: 'Agency or in-house team',
    situation: 'The same campaign, rebuilt every month',
    body: 'Products times languages times formats times partners. Add a market and the work multiplies, add a channel and it multiplies again. The design is not the bottleneck, the versioning is.',
    answer: 'Build the campaign once as a system, then let the data vary instead of the files.',
    cta: 'See the ad system build',
    href: '/offerings/design-system',
  },
  {
    id: 'sprint',
    who: 'Production lead with a date',
    situation: 'One thing is broken and it ships this week',
    body: 'A pipeline that fell over, a handover that never happened, or a format nobody on the team can build without waiting for a specialist.',
    answer: 'One week, one deliverable, fixed price. Something working at the end of it, documented, yours to run.',
    cta: 'See what a sprint covers',
    href: '/offerings/sprint',
  },
  {
    id: 'audit',
    who: 'Head of production',
    situation: 'It is slow and nobody can say where',
    body: 'The team is busy, the work is late, and every estimate is a guess, because nobody has measured which steps actually cost the days.',
    answer: 'A week inside the process, a written report naming where the time goes, and a roadmap ordered by payback.',
    cta: 'See what the audit covers',
    href: '/offerings/audit',
  },
  {
    /**
     * The hub situation. Added because the other three describe work
     * that is late or tangled, and this one describes work that ships
     * and then comes back, which is a different cost and a different
     * buyer: whoever owns the margin on a distributed production line.
     */
    id: 'hubs',
    who: 'Production lead across hubs',
    situation: 'Work goes out, corrections come back',
    body: 'Every correction round is paid for twice, once to make the asset and once to fix it. The brief, the feed and the template are where that starts, not the resizing.',
    answer: 'Guardrails at the handoff: feeds validated before they run, text that fits in every language, naming that survives the round trip.',
    // Points at tooling rather than the audit, which 03 already takes.
    // Four situations with four destinations also matches the ladder:
    // a feed validator or a text-fit rule is a built thing, not a
    // diagnosis, and sending both cards to the same page reads as a
    // copy-paste slip rather than a choice.
    cta: 'See the guardrail tooling',
    href: '/offerings/tooling',
  },
] as const;

const TIERS = [
  {
    id: 'audit',
    name: 'Workflow audit',
    price: priceLabel(PRICING.audit),
    body: 'One week inside your production process. You get a written report naming the bottlenecks and a roadmap ordered by payback.',
    includes: [
      'Written audit report',
      'Roadmap ordered by payback',
      `Credited in full against a build booked within ${AUDIT_CREDIT_DAYS} days`,
    ],
    cta: 'See what is included',
    href: '/offerings/audit',
    status: null,
    highlighted: true,
  },
  {
    id: 'sprint',
    name: 'Build sprint',
    price: priceLabel(PRICING.sprint),
    body: 'One week, one deliverable. A working pipeline, a rebuilt design system, or a DCO setup, with documentation and handover.',
    includes: ['Working deliverable, not a deck', 'Full documentation', 'Your team owns the result'],
    cta: 'See what is included',
    href: '/offerings/sprint',
    status: null,
    highlighted: false,
  },
  {
    id: 'tooling',
    name: 'Pipeline tooling',
    price: priceLabel(PRICING.tooling),
    body: 'A Figma plugin, a build and preview pipeline, an automated delivery step. Built against your library and your delivery targets, then handed over with the source.',
    includes: [
      'Scoped to your workflow, not off a shelf',
      'Source and documentation included',
      `Optional tool care, ${priceLabel(PRICING.toolCare)}`,
    ],
    cta: 'See what is included',
    href: '/offerings/tooling',
    status: null,
    highlighted: false,
  },
  {
    id: 'system',
    name: 'Ad system build',
    price: priceLabel(PRICING.designSystem),
    body: 'Tokens, components and templates in one Figma library, built feed-ready, so a campaign is a set of dropdowns rather than a folder of files.',
    includes: [
      'Library, feed spec and documentation',
      'Hands-on workshop for your team',
      'Phased, fixed price per phase',
    ],
    cta: 'See what is included',
    href: '/offerings/design-system',
    status: null,
    highlighted: false,
  },
];

const TESTIMONIALS = [
  { quote: 'As a cornerstone of our development team he was instrumental in creating high-quality HTML ads for key Google clients. He built new workflows that improved the team\u2019s efficiency and directly contributed to exceeding client ROI expectations.', name: 'Kristina Brown', role: 'Senior Program Manager, Monks', initials: 'KB' },
  { quote: 'From building automated pipelines to writing smart scripts, Xavier always finds a way to add value. On a large client project his framework let us render assets at massive scale in a fraction of the time.', name: 'Tim Wolters', role: 'Design Lead, Monks', initials: 'TW' },
  { quote: 'He organises and delivers large-scale projects so they are built to scale. Beyond the technical skill in areas like web animation, Xavi is a natural leader who supports the development of his colleagues.', name: 'Pablo Carreira', role: 'Lead Display Developer', initials: 'PC' },
  { quote: 'A focused professional who bridges business objectives with client needs, making sure expectations are met with precision. His leadership sets the standard.', name: 'Jordan Maders', role: 'Director, Post Production', initials: 'JM' },
];

const CASES = [
  {
    slug: 'bmw-mini',
    client: 'BMW / MINI',
    accent: 'bmw',
    headline: 'One master build, 27 markets',
    body: 'Display production rebuilt as a feed-driven pipeline, so adding a market became a data entry task instead of a production task.',
    figures: [
      { value: '34,000', label: 'Assets produced' },
      { value: '27+', label: 'Markets served' },
      { value: '71%', label: 'Lower cost per asset' },
    ],
  },
  {
    slug: 'gtech',
    client: 'Google gTech',
    accent: 'gtech',
    headline: 'Display delivery across three regions, one standard',
    body: 'Leading the display team across AMER, EMEA and APAC, where three hubs had been solving the same problem three different ways.',
    figures: [
      { value: '15+', label: 'Developers led' },
      { value: '95+', label: 'Markets covered' },
      { value: '230%', label: 'Conversion lift' },
    ],
  },
  {
    slug: 'fbto',
    client: 'FBTO',
    accent: 'fbto',
    headline: 'Jij kiest. So the ad had to let you',
    body: 'FBTO\u2019s platform is you choose, and the policy is eleven modules you assemble. Three rich media formats that moved the choosing into the placement.',
    award: 'Weborama Campaign of the Year nominee',
    // The three figures that sat here, 12.6s time in frame, 3x CTR
    // and 61% recall lift, had no source in the portfolio, the
    // creative or anywhere else. They are replaced with facts the
    // creative itself states rather than restated as if measured.
    figures: [
      { value: '11', label: 'Cover modules' },
      { value: '3', label: 'Rich media formats' },
      { value: '2 min', label: 'To complete a policy' },
    ],
  },
  {
    slug: 'huawei',
    client: 'Huawei',
    accent: 'huawei',
    headline: 'A phone you can turn over, in under 150KB',
    body: 'Four finishes and both faces of the device in a rich media unit, built with one masked path refilled rather than four assets.',
    award: 'Weborama APTO',
    figures: [
      { value: '<150KB', label: 'Creative weight' },
      { value: '52%', label: 'Engagement lift' },
      { value: '78%', label: 'Viewability' },
    ],
  },
];

// ═════════════════════════════════════════════════════════════════
// PAGE
// ═════════════════════════════════════════════════════════════════
export default function Home() {
  const [booted, setBooted] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const heroRef = useRef<HTMLElement>(null);
  const progressRef = useRef<HTMLDivElement>(null);
  const [state, handleSubmit] = useForm('xdkqvorr');

  const finishBoot = useCallback(() => {
    setBooted(true);
    try { sessionStorage.setItem('xcs-booted', '1'); } catch { /* private mode */ }
  }, []);

  // Boot only on a first visit this session, and never when the
  // visitor has asked for reduced motion. The head script in
  // layout.tsx already decided and hid the body; this layout effect
  // mounts the boot screen before first paint, then reveals.
  useIsomorphicLayoutEffect(() => {
    const root = document.documentElement;
    if (root.dataset.boot) setBooted(false);
    delete root.dataset.boot;
  }, []);

  // ─── Animation. Wrapped in matchMedia so the reduced-motion
  //     branch never creates the tweens at all.
  //
  //     useLayoutEffect, not useEffect: it runs synchronously before
  //     the browser paints, so a gsap.from() never shows the frame
  //     where the element is still visible. useEffect runs after
  //     paint, which is what made the page flash. ────────────────
  useIsomorphicLayoutEffect(() => {
    if (!booted) return;
    gsap.registerPlugin(ScrollTrigger);

    const ctx = gsap.context(() => {
      const mm = gsap.matchMedia();

      mm.add('(prefers-reduced-motion: no-preference)', () => {
        if (progressRef.current) {
          gsap.set(progressRef.current, { scaleX: 0 });
          gsap.to(progressRef.current, {
            scaleX: 1,
            ease: 'none',
            scrollTrigger: { trigger: document.body, start: 'top top', end: 'bottom bottom', scrub: 0.3 },
          });
        }

        // Hero entrance is CSS (.enter in globals.css) and the headline
        // is a [data-split] reveal (lib/motion.ts). gsap.from() here
        // caused a flash: useEffect runs after first paint, so the
        // hero painted visible, then snapped to opacity 0.
      });

      // Always-on drift for the feed, faster while the page is scrolling.
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        const drift = gsap.utils.toArray<HTMLElement>('.hs-track').map((track, i) => {
          const down = i % 2 === 0;
          return gsap.fromTo(
            track,
            { yPercent: down ? -25 : 0 },
            { yPercent: down ? 0 : -25, duration: 46 + i * 7, ease: 'none', repeat: -1 },
          );
        });
        const boost = { s: 1, to: 1 };
        const apply = () => drift.forEach((d) => d.timeScale(boost.s));
        const tick = () => {
          boost.to += (1 - boost.to) * 0.06;
          boost.s += (boost.to - boost.s) * 0.12;
          apply();
        };
        gsap.ticker.add(tick);
        ScrollTrigger.create({
          start: 0,
          end: 'max',
          onUpdate: (self) => { boost.to = gsap.utils.clamp(1, 9, 1 + Math.abs(self.getVelocity()) / 350); },
        });
        return () => gsap.ticker.remove(tick);
      });

      // Mobile: no pin (it fights the browser chrome). The feed flattens as the hero
      // scrolls through, and the unit count rises at the bottom.
      mm.add('(max-width: 1023px) and (prefers-reduced-motion: no-preference)', () => {
        if (!heroRef.current) return;
        const count = { n: 0 };
        const counter = rootRef.current?.querySelector('.hw-count');
        gsap.timeline({
          scrollTrigger: { trigger: heroRef.current, start: 'top 15%', end: 'bottom bottom', scrub: 0.6 },
        })
          .to('.hs-tilt', { rotateY: -6, rotateZ: -3, scale: 1.05, ease: 'none', duration: 1 }, 0)
          // Reveal, as on desktop: the columns rise into place, then the copy gives way and the scrim clears.
          .fromTo('.hs-col', { yPercent: 14, opacity: 0.2 }, { yPercent: 0, opacity: 1, ease: 'none', duration: 0.5, stagger: 0.06 }, 0)
          .to('.hero-copy > *, .hero-visual', { autoAlpha: 0.12, y: -40, ease: 'none', duration: 0.3 }, 0.55)
          .to('.hs-scrim', { opacity: 0, ease: 'none', duration: 0.4 }, 0.5)
          .to(count, { n: 144, ease: 'none', duration: 0.5, onUpdate: () => { if (counter) counter.textContent = String(Math.round(count.n)); } }, 0.5)
          .fromTo('.hw-caption', { opacity: 0 }, { opacity: 1, ease: 'none', duration: 0.25 }, 0.5);
      });

      // Pinned scene: the copy and device give way to the full feed,
      // flattening and filling the screen, then the page carries on.
      // Desktop only; small screens keep the plain hero.
      //
      // Pin length is a budget, not a free parameter. At +=150% the
      // hero plus pin ran to 2.4 viewports, so the first substantive
      // line on the page sat 2,070px down and a visitor had to scroll
      // through two and a half screens of animation to reach it. That
      // is the boot-sequence mistake in a prettier form.
      //
      // At +=70% the whole choreography still plays, just tighter,
      // and the calculator arrives about a screen sooner.
      mm.add('(min-width: 1024px) and (prefers-reduced-motion: no-preference)', () => {
        if (!heroRef.current) return;
        const count = { n: 0 };
        const counter = rootRef.current?.querySelector('.hw-count');
        gsap.timeline({
          scrollTrigger: {
            trigger: heroRef.current,
            start: 'top 64px',
            end: '+=70%',
            pin: true,
            scrub: 0.8,
            anticipatePin: 1,
          },
        })
          .to('.hero-copy', { autoAlpha: 0, x: -80, duration: 0.3, ease: 'power3.in' }, 0)
          .to('.hero-visual', { scale: 0.82, autoAlpha: 0, duration: 0.35, ease: 'power3.in' }, 0)
          .to('.hs-scrim', { opacity: 0, duration: 0.5, ease: 'power2.inOut' }, 0.1)
          .to('.hs-tilt', { rotateY: -4, rotateZ: -2, scale: 1.02, duration: 0.8, ease: 'power2.inOut' }, 0)
          .to(count, { n: 144, duration: 0.7, ease: 'power2.out', onUpdate: () => { if (counter) counter.textContent = String(Math.round(count.n)); } }, 0.3)
          .to('.hw-caption', { opacity: 1, duration: 0.25, ease: 'power2.out' }, 0.65)
          .fromTo('.hw-caption > div', { y: 40, scale: 0.94 }, { y: 0, scale: 1, duration: 0.3, ease: 'power3.out' }, 0.65);
      });

      return () => mm.revert();
    }, rootRef);

    return () => ctx.revert();
  }, [booted]);

  useScrollReveal(rootRef, booted);

  const goTo = (id: string) => {
    scrollToId(id);
    setMenuOpen(false);
  };

  const NAV = [
    { label: 'The cost', id: 'cost' },
    { label: 'Ways to work', id: 'toolbox' },
    { label: 'Work', id: 'work' },
    { label: 'Contact', id: 'contact' },
  ];

  return (
    <div ref={rootRef} className={`min-h-screen overflow-x-hidden bg-ink-800 text-fg-muted noise-overlay${booted ? '' : ' booting'}`}>
      {!booted && <BootSequence onComplete={finishBoot} />}
      <div className="crt-overlay" aria-hidden="true" />
      <div ref={progressRef} className="scroll-progress w-full" aria-hidden="true" />

      <a
        href="#main"
        className="sr-only-focusable absolute left-4 top-4 z-[80] bg-neon px-4 py-2 text-on-neon"
      >
        Skip to content
      </a>

      {/* ─── NAV ─── */}
      <nav className="fixed inset-x-0 top-0 z-50 border-b border-line bg-ink-800/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5 sm:px-8">
          <button onClick={() => goTo('top')} aria-label="x-code.studio, back to top">
            <Wordmark />
          </button>

          <div className="hidden items-center gap-6 md:flex">
            {NAV.map((item) => (
              <button
                key={item.id}
                onClick={() => goTo(item.id)}
                className="text-small text-fg-muted transition-colors hover:text-neon"
              >
                {item.label}
              </button>
            ))}
            <Button onClick={() => goTo('cost')} size="sm">
              Check your numbers
            </Button>
          </div>

          <button
            onClick={() => setMenuOpen(!menuOpen)}
            className="p-2 text-fg-muted md:hidden"
            aria-expanded={menuOpen}
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
          >
            {menuOpen ? <X size={24} /> : <Menu size={24} />}
          </button>
        </div>

        {menuOpen && (
          <div className="border-b border-line bg-ink-600 md:hidden">
            <div className="space-y-1 px-5 py-3">
              {NAV.map((item) => (
                <button
                  key={item.id}
                  onClick={() => goTo(item.id)}
                  className="block w-full py-3 text-left text-body text-fg-muted hover:text-neon"
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </nav>

      <main id="main" className="pt-16">
        {/* ─── HERO ─── */}
        <section
          ref={heroRef}
          id="top"
          className="relative flex min-h-[calc(100svh-4rem)] items-center overflow-hidden border-b border-line"
        >
          <div className="hero-aurora z-0" aria-hidden="true" />
          <HeroFeed />
          <div className="absolute inset-0 z-[1] grid-bg" aria-hidden="true" />

          <div className="hero-content relative z-10 mx-auto grid w-full max-w-7xl gap-10 px-5 max-lg:gap-6 max-lg:pb-[85svh] max-lg:pt-10 sm:px-8 lg:grid-cols-[0.85fr_1.15fr] lg:items-center lg:gap-8">
            <div className="hero-copy max-lg:contents">
              <p className="enter enter-1 terminal mb-6 inline-block w-fit border border-neon/50 px-3 py-1 max-lg:order-1 max-lg:mb-0 text-label uppercase tracking-label text-neon">
                Ad-tech production tooling
              </p>

              <h1 data-split className="text-[clamp(1.75rem,8.6vw,2.5rem)] font-bold leading-[1.1] tracking-hero text-fg max-lg:order-2 md:text-display">
                Build it once.
                <br />
                Ship it{' '}
                <span className="text-neon neon-glow-strong">everywhere</span>.
              </h1>

              <p className="enter enter-3 mt-6 max-w-xl text-body text-fg-muted max-lg:order-4 max-lg:mt-0 md:text-h3">
                I build the template systems, feed rules and QA guardrails that stop
                high-volume production leaking margin between design, markets and
                delivery hubs. Eighteen years in display: six at Monks on BMW and
                Google, before that Huawei and FBTO at ThisPageAmsterdam.
              </p>

              <div className="enter enter-4 mt-10 flex flex-col gap-4 max-lg:order-5 max-lg:mt-2 sm:flex-row sm:flex-wrap">
                <Button onClick={() => goTo('cost')} size="lg" className="sm:whitespace-nowrap">
                  See what manual work costs
                </Button>
                <Button onClick={() => goTo('work')} variant="secondary" size="lg" className="sm:whitespace-nowrap">
                  See the work
                </Button>
              </div>
            </div>

            <div className="hero-visual w-full max-lg:order-3">
              <div className="enter enter-5">
                <AdaptiveStage />
              </div>
            </div>
          </div>

          <div
            className="absolute bottom-8 left-1/2 z-10 flex -translate-x-1/2 flex-col items-center text-fg-subtle max-lg:hidden"
            aria-hidden="true"
          >
            <span className="mb-2 text-label uppercase tracking-label">Scroll</span>
            <ChevronDown size={16} className="scroll-indicator" />
          </div>
        </section>

        {/* ─── LIVE UNITS ─── */}
        {/*
            Proof before argument.

            Everything below this is a claim: the calculator, the
            testimonials, the tiers. This is the one thing on the
            page that is not. The units are the actual builds from
            the BMW and MINI campaign, served from where they live
            and running at the size they shipped.

            It sits directly under the hero because it is the fastest
            way to establish that the person writing the rest of the
            page has done the work. Three units, not the full wall:
            see the note in LiveUnits. */}
        <Section id="live">
          <div className="contents">
            <SectionHeading
              eyebrow="Running right now"
              lede="Four real units, dealt from the archive, at the sizes they shipped. Running here, not screenshots of them."
            >
              This is the actual work
            </SectionHeading>

            <LiveUnits baseUrl={BANNER_ORIGIN} />

            {/* Nothing follows the units on purpose.

                This held two things that are now gone. An agency credit
                reading "Delivered as part of the team at Monks", which
                was true while every unit was BMW or MINI and stopped
                being true once older clients joined the set: one line
                cannot attribute a mixed set correctly, and each case
                page carries its own credit anyway. Then a pointer to
                the BMW and MINI case, which competed with the section's
                own call to action and sent people sideways out of the
                page at the exact moment the work had just proved
                itself. The case is still reachable from the work
                section, where going deeper is the point. */}
          </div>
        </Section>

        {/* ─── COST ─── */}
        <Section id="cost" tone="raised">
          <div className="contents">
            {/* Heading and lede follow the model. They used to promise
                the cost of versioning, which is what the old estimator
                measured. This one measures rework, and a heading that
                promises one thing above a calculator that computes
                another is the kind of mismatch an ops buyer notices
                first. */}
            <SectionHeading
              eyebrow="Start here"
              lede="Most production margin goes on building the same asset twice. Almost nobody counts the rounds, so almost nobody sees it."
            >
              What the corrections cost you
            </SectionHeading>
            <CostEstimator />
          </div>
        </Section>

        {/* ─── PROOF ─── */}
        <Section id="proof">
          <div className="contents">
            <SectionHeading lede="Four colleagues from Monks, quoted from LinkedIn.">
              What the people I built this with say
            </SectionHeading>

            <ul className="grid gap-6 md:grid-cols-2">
              {TESTIMONIALS.map((t, i) => (
                <li key={t.name} data-reveal-item={i % 2 ? 'right' : 'left'}>
                  <Card interactive>
                    <Linkedin size={16} className="absolute right-5 top-5 text-signal" aria-hidden="true" />
                    <blockquote className="pr-8 text-small leading-relaxed text-fg-muted">
                      {t.quote}
                    </blockquote>
                    <footer className="mt-6 flex items-center gap-3">
                      <span
                        className="flex h-10 w-10 items-center justify-center rounded-full border border-line-strong bg-ink-700 text-label font-bold text-neon"
                        aria-hidden="true"
                      >
                        {t.initials}
                      </span>
                      <span>
                        <span className="block text-small font-bold text-fg">{t.name}</span>
                        <span className="block text-label text-fg-subtle">{t.role}</span>
                      </span>
                    </footer>
                  </Card>
                </li>
              ))}
            </ul>
          </div>
        </Section>

        {/* ─── ROUTES ─── */}
        {/*
            Situation before price.

            The tiers below are ordered by what they cost, which is
            the studio's view of the ladder and not the reader's. A
            head of production does not arrive knowing whether they
            are an audit or a sprint; they arrive knowing their team
            rebuilt the same campaign four times last month. These
            three routes let them recognise themselves first and meet
            the price second.

            Deliberately three, and deliberately not a fourth for
            "something else": a route nobody fits is worse than none,
            and the contact form is two sections down. */}
        <Section id="routes">
          <div className="contents">
            <SectionHeading lede="Most people arrive in one of four situations. Start from the one that sounds like yours.">
              Where are you right now?
            </SectionHeading>

            <ol className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {ROUTES.map((r, i) => (
                <li key={r.id} data-reveal-item="scale">
                  <Card interactive>
                    <p className="terminal text-label uppercase tracking-label text-signal">
                      {String(i + 1).padStart(2, '0')} / {r.who}
                    </p>
                    <h3 className="mt-3 text-h3 font-bold text-fg">{r.situation}</h3>
                    <p className="mt-4 flex-grow text-small text-fg-muted">{r.body}</p>
                    <p className="mb-5 mt-5 border-t border-line pt-5 text-small text-fg-subtle">
                      {r.answer}
                    </p>
                    {/* md, not sm: sm renders 37px tall and the
                        accessibility floor here is a 44px target. */}
                    <Button href={r.href} variant="secondary" size="md" className="w-full">
                      {r.cta}
                    </Button>
                  </Card>
                </li>
              ))}
            </ol>
          </div>
        </Section>

        {/* ─── TIERS ─── */}
        <Section id="toolbox" tone="raised">
          <div className="contents">
            {/* The promise sentence is the site's anchor: every offer is
                a tier of it, so it gets extended rather than replaced.
                "A system with guardrails" is the addition; "your team
                can run it without me" is the part that must survive,
                because it is what separates this from staffing. */}
            <SectionHeading lede="One promise underneath all four: manual ad production becomes a system with guardrails, and your team can run it without me.">
              Four ways to work with this
            </SectionHeading>

            {/* Only platforms there is shipped work on. The draft plan
                listed five more; naming a platform invites the buyer to
                ask about it on the first call. */}
            <p className="terminal mb-6 text-label uppercase tracking-label text-fg-subtle">
              Delivers into Adform, Google DV360, Google Studio and Meta
            </p>

            <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {TIERS.map((tier) => (
                <li key={tier.id} data-reveal-item="scale">
                  <Card highlighted={tier.highlighted} interactive={!tier.highlighted}>
                    {tier.status && (
                      <span className="absolute right-0 top-0 bg-signal px-2 py-0.5 text-label font-bold uppercase tracking-label text-ink-800">
                        {tier.status}
                      </span>
                    )}
                    <h3 className="text-h3 font-bold text-fg">{tier.name}</h3>
                    <p className="mt-1 text-small text-fg-subtle">{tier.price}</p>
                    <p className="mt-4 border-b border-line pb-5 text-small text-fg-muted">
                      {tier.body}
                    </p>
                    <ul className="my-6 flex-grow space-y-2">
                      {tier.includes.map((item) => (
                        <li key={item} className="flex items-start gap-2 text-small text-fg-muted">
                          <CheckCircle size={14} className="mt-1 shrink-0 text-signal" aria-hidden="true" />
                          {item}
                        </li>
                      ))}
                    </ul>
                    {/* md, not sm. sm renders these at 38 to 40px and
                        the accessibility floor on this site is a 44px
                        target, the same reason the route cards above
                        were bumped. These are the primary conversion
                        buttons, so they are the worst place to miss
                        it. */}
                    <Button
                      href={tier.href}
                      variant={tier.highlighted ? 'primary' : 'secondary'}
                      size="md"
                      className="w-full"
                    >
                      {tier.cta}
                    </Button>
                  </Card>
                </li>
              ))}
            </ul>

            {/* Entry step, deliberately after the four and not beside
                them. It is not a fifth way to work, it is a cheaper
                way to find out whether any of the four is worth
                buying, so putting it in the grid would have it
                compete with the things it is meant to lead to.

                The five days are ELAPSED. At five billable days this
                is €25/hr, under the VBAR presumption, which is the
                mistake the €995 audit was rewritten to fix. The scope
                line is what keeps the two apart, so it stays. */}
            <div className="mt-12 rounded-card border border-line-strong bg-ink-600 p-8">
              <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
                <div className="max-w-2xl">
                  <p className="terminal text-label uppercase tracking-label text-signal">
                    Start smaller
                  </p>
                  <h3 className="mt-3 text-h3 font-bold text-fg">
                    Guardrails pilot, {PRICING.pilot.label}
                  </h3>
                  <p className="mt-3 text-small text-fg-muted">
                    One live campaign of yours, checked end to end: templates,
                    feed, handoff pack and localisation files. You get a written
                    fix list ranked by what each one costs you, with the examples
                    taken from your own campaign rather than someone else&apos;s.
                  </p>
                  <p className="mt-4 text-small text-fg-subtle">
                    {deliveryLabel(DELIVERY.pilot)}. One campaign and one market
                    set, no build work included. Credited in full against an audit
                    or a sprint booked within {AUDIT_CREDIT_DAYS} days, so if it
                    tells you nothing new it has cost you nothing.
                  </p>
                </div>
                <Button href="#contact" variant="secondary" size="md" className="shrink-0">
                  Start with a pilot
                </Button>
              </div>
            </div>
          </div>
        </Section>

        {/* ─── WORK ─── */}
        <Section id="work">
          <div className="contents">
            <SectionHeading lede="Four campaigns, delivered as part of the teams at Monks and ThisPageAmsterdam. The pipelines I build now came out of this work.">
              The work behind it
            </SectionHeading>

            <ul className="space-y-6">
              {CASES.map((c) => (
                <li key={c.slug} data-accent={c.accent} data-reveal-item>
                  <Link href={`/cases/${c.slug}`} className="group block">
                    <Card interactive className="md:flex-row md:items-center md:gap-10">
                      <div className="md:flex-1">
                        <div className="flex flex-wrap items-center gap-3">
                          <p className="text-label uppercase tracking-label text-accent">{c.client}</p>
                          {c.award && (
                            <p className="rounded-card border border-accent/40 px-2 py-0.5 text-label text-accent">
                              {c.award}
                            </p>
                          )}
                        </div>
                        <h3 className="mt-3 text-h2 font-bold text-fg">{c.headline}</h3>
                        <p className="mt-3 max-w-xl text-small text-fg-muted">{c.body}</p>
                        <span className="mt-5 flex items-center gap-2 text-small font-bold text-accent">
                          Read the case
                          <ArrowRight
                            size={14}
                            className="transition-transform group-hover:translate-x-1"
                            aria-hidden="true"
                          />
                        </span>
                      </div>

                      <dl className="mt-8 grid shrink-0 grid-cols-3 gap-6 border-t border-line pt-6 md:mt-0 md:w-72 md:border-l md:border-t-0 md:pl-10 md:pt-0">
                        {c.figures.map((f) => (
                          <div key={f.label}>
                            <dt className="sr-only">{f.label}</dt>
                            <dd className="text-h3 font-bold text-fg tabular-nums">{f.value}</dd>
                            <p className="mt-1 text-label text-fg-subtle">{f.label}</p>
                          </div>
                        ))}
                      </dl>
                    </Card>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </Section>

        {/* ─── CONTACT ─── */}
        <Section id="contact" tone="raised" width="prose">
          <div className="contents">
            {state.succeeded ? (
              <div className="rounded-card border border-neon/40 bg-neon/5 p-10 text-center">
                <CheckCircle size={48} className="mx-auto mb-4 text-neon" aria-hidden="true" />
                <h2 className="text-h2 font-bold text-fg">Got it</h2>
                <p className="mt-2 text-body text-fg-muted">
                  You will hear back from me within two working days.
                </p>
              </div>
            ) : (
              <>
                {/* The heading stays broad. "Tell me where corrections
                    come back from" was the drafted version, and it is a
                    better hook, but it speaks to one of the four
                    situations above and shuts out the other three. It
                    leads the lede instead. */}
                <SectionHeading lede="Where do corrections come back from? One reply from me within two working days. If it is not something I can fix, I will say so.">
                  Tell me what is broken
                </SectionHeading>

                <form onSubmit={handleSubmit} className="space-y-8">
                  <div className="grid gap-6 sm:grid-cols-2">
                    <div>
                      <label htmlFor="name" className="mb-2 block text-small font-medium text-fg">
                        Your name
                      </label>
                      <input
                        id="name"
                        name="name"
                        type="text"
                        required
                        autoComplete="name"
                        placeholder="Jane Doe"
                        className="w-full rounded-card border border-line-strong bg-ink-800 p-3 text-small text-fg placeholder:text-fg-placeholder focus:border-neon"
                      />
                    </div>
                    <div>
                      <label htmlFor="email" className="mb-2 block text-small font-medium text-fg">
                        Work email
                      </label>
                      <input
                        id="email"
                        name="email"
                        type="email"
                        required
                        autoComplete="email"
                        placeholder="jane@agency.com"
                        className="w-full rounded-card border border-line-strong bg-ink-800 p-3 text-small text-fg placeholder:text-fg-placeholder focus:border-neon"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="need" className="mb-2 block text-small font-medium text-fg">
                      What do you need
                    </label>
                    <select
                      id="need"
                      name="need"
                      required
                      defaultValue=""
                      className="w-full rounded-card border border-line-strong bg-ink-800 p-3 text-small text-fg focus:border-neon"
                    >
                      <option value="" disabled>Choose one</option>
                      <option value="tooling">A tool for my pipeline ({priceLabel(PRICING.tooling)})</option>
                      <option value="audit">A workflow audit ({PRICING.audit.label})</option>
                      <option value="sprint">A build sprint ({PRICING.sprint.label})</option>
                      <option value="design-system">A design system build ({priceLabel(PRICING.designSystem)})</option>
                      <option value="workshop">Team training ({PRICING.workshop.label})</option>
                      <option value="other">Something else</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="message" className="mb-2 block text-small font-medium text-fg">
                      What is the situation
                    </label>
                    <textarea
                      id="message"
                      name="message"
                      rows={4}
                      required
                      placeholder="Roughly how many assets per campaign, and where it currently gets stuck."
                      className="w-full resize-y rounded-card border border-line-strong bg-ink-800 p-3 text-small text-fg placeholder:text-fg-placeholder focus:border-neon"
                    />
                  </div>

                  <Button type="submit" size="lg" loading={state.submitting}>
                    Send
                  </Button>
                </form>
              </>
            )}
          </div>
        </Section>

        {/* ─── FOOTER ─── */}
        <footer className="bg-ink-800 pb-28 pt-20">
          <div className="mx-auto max-w-6xl px-5 sm:px-8">
            <div className="mb-12 grid gap-12 md:grid-cols-2">
              <div>
                <div className="mb-5">
                  <Wordmark />
                </div>
                <p className="max-w-md text-small text-fg-muted">
                  Ad-tech production tooling. I turn manual ad production into automated
                  pipelines, and teach teams to run them.
                </p>
                <a
                  href={`mailto:${BUSINESS.email}`}
                  className="mt-5 inline-block text-small text-neon hover:underline"
                >
                  {BUSINESS.email}
                </a>
              </div>

              <nav aria-label="Footer" className="md:text-right">
                <h2 className="mb-5 text-h3 font-bold text-fg">Elsewhere</h2>
                <ul className="flex flex-col gap-3 md:items-end">
                  <li>
                    <a
                      href="https://linkedin.com/in/xavier-garcia-diez"
                      className="inline-flex items-center gap-2 text-small text-fg-muted hover:text-fg"
                    >
                      LinkedIn <ExternalLink size={12} aria-hidden="true" />
                    </a>
                  </li>
                  <li>
                    <a
                      href="https://github.com/xaviergdiez"
                      className="inline-flex items-center gap-2 text-small text-fg-muted hover:text-fg"
                    >
                      GitHub <ExternalLink size={12} aria-hidden="true" />
                    </a>
                  </li>
                  {BUSINESS.kvk && (
                    <li className="mt-3 text-label text-fg-subtle">
                      KVK {BUSINESS.kvk}
                      {BUSINESS.btw ? ` · BTW ${BUSINESS.btw}` : ''}
                    </li>
                  )}
                </ul>
              </nav>
            </div>

            <div className="flex flex-col gap-4 border-t border-line pt-8 text-label text-fg-subtle sm:flex-row sm:justify-between">
              <p>© {new Date().getFullYear()} x-code.studio · {BUSINESS.city}</p>
              <ul className="flex gap-6">
                <li><Link href="/privacy" className="hover:text-neon">Privacy</Link></li>
                <li><Link href="/terms" className="hover:text-neon">Terms</Link></li>
              </ul>
            </div>
          </div>
        </footer>
      </main>
    </div>
  );
}
