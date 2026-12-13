import {Check} from 'lucide-react';
import {HOW_IT_WORKS_STAGES} from '../data/studioContent';
import type {PageRoute} from '../types/studio';
import {AmbientBackground} from '../components/common/AmbientBackground';
import {CtaBanner} from '../components/common/CtaBanner';
import {ScrollReveal} from '../components/common/ScrollExperience';
import {SectionHeader} from '../components/common/SectionHeader';

interface HowItWorksPageProps {
  onNavigate: (page: PageRoute) => void;
}

const DELIVERY_HANDOFF_ITEMS = [
  'Production-ready deployment and domain/HTTPS verification',
  'Clean, well-structured React + TypeScript codebase ready for version control',
  'Responsive verification across desktop, tablet, and mobile viewports',
  'Accessible forms, semantic landmarks, and WCAG AA color contrast',
  'Modular data and API boundaries prepared for future backend or admin expansion',
  'Technical setup notes and post-launch handover walkthrough',
];

export function HowItWorksPage({onNavigate}: HowItWorksPageProps) {
  return (
    <div>
      {/* Header */}
      <section className="relative overflow-hidden border-b border-border-grey bg-obsidian py-16 sm:py-20">
        <AmbientBackground variant="subtle" showGeometric={false} />
        <div className="relative mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl">
            <p className="text-xs font-semibold tracking-wide text-gold">
              How It Works
            </p>
            <h1 className="mt-3 font-display text-4xl font-bold tracking-tight text-warm-white sm:text-5xl">
              From initial enquiry to final delivery in six clear stages.
            </h1>
            <p className="mt-5 text-base leading-relaxed text-soft-grey sm:text-lg">
              Every client project follows a transparent sequence covering
              discovery discussion, scope alignment, development, review
              checkpoints, payment milestones, and final handover.
            </p>
          </div>
        </div>
      </section>

      {/* Complete 6-Stage Client Workflow */}
      <section className="border-b border-border-grey bg-charcoal py-16 sm:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          {/* Quick 6-stage horizontal rail */}
          <div className="mb-10 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {HOW_IT_WORKS_STAGES.map((stage) => (
              <a
                key={`nav-${stage.step}`}
                href={`#stage-${stage.step}`}
                className="group rounded-xl border border-border-grey bg-obsidian/70 px-3.5 py-3 transition-colors hover:border-gold/70 hover:bg-graphite focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
              >
                <span className="block font-mono text-[11px] font-semibold text-gold tabular-nums">
                  {stage.step}
                </span>
                <span className="mt-1 block truncate text-xs font-semibold text-warm-white transition-colors group-hover:text-gold-champagne">
                  {stage.title}
                </span>
              </a>
            ))}
          </div>

          <div className="space-y-6">
            {HOW_IT_WORKS_STAGES.map((stage) => (
              <ScrollReveal key={stage.step}>
                <article
                  id={`stage-${stage.step}`}
                  className="group relative scroll-mt-24 overflow-hidden rounded-2xl border border-border-grey bg-graphite p-6 transition-[border-color,box-shadow] duration-200 hover:border-gold/65 hover:shadow-[0_18px_40px_-10px_rgba(0,0,0,0.75)] sm:p-8"
                >
                  <div
                    aria-hidden="true"
                    className="absolute inset-x-0 top-0 h-px origin-left scale-x-0 bg-gradient-to-r from-gold via-gold-champagne to-transparent transition-transform duration-300 group-hover:scale-x-100"
                  />
                  <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
                    <div className="lg:col-span-5">
                      <p className="font-mono text-xs font-semibold text-gold tabular-nums">
                        Stage {stage.step}
                      </p>
                      <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-warm-white">
                        {stage.title}
                      </h2>
                      <p className="mt-3 text-sm leading-relaxed text-soft-grey sm:text-base">
                        {stage.summary}
                      </p>
                      {stage.requiresApprovalNote && (
                        <p className="mt-4 text-xs font-medium text-gold">
                          Note: {stage.requiresApprovalNote}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-col justify-between border-t border-border-grey pt-6 lg:col-span-7 lg:border-t-0 lg:border-l lg:pl-8 lg:pt-0">
                      <div>
                        <h3 className="font-display text-sm font-semibold text-warm-white">
                          What Happens in This Stage
                        </h3>
                        <ul className="mt-4 space-y-2.5">
                          {stage.activities.map((activity) => (
                            <li
                              key={activity}
                              className="flex items-start gap-2.5 text-sm text-warm-white/90"
                            >
                              <Check
                                className="mt-0.5 h-4 w-4 shrink-0 text-gold"
                                aria-hidden="true"
                              />
                              <span>{activity}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <div className="mt-6 border-t border-border-grey pt-4 text-xs text-soft-grey">
                        <span className="font-semibold text-warm-white">
                          Stage Output:
                        </span>{' '}
                        {stage.clientOutput}
                      </div>
                    </div>
                  </div>
                </article>
              </ScrollReveal>
            ))}
          </div>
        </div>
      </section>

      {/* Final Delivery Standards */}
      <section className="border-b border-border-grey bg-obsidian py-16 text-warm-white sm:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <ScrollReveal>
            <SectionHeader
              kicker="Final Delivery"
              title="What ships with every completed engagement."
              description="Clean handover standards ensure you retain full clarity over your live website or application."
            />

            <div className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {DELIVERY_HANDOFF_ITEMS.map((item) => (
                <div
                  key={item}
                  className="flex items-start gap-3 rounded-xl border border-border-grey bg-charcoal p-5"
                >
                  <Check
                    className="mt-0.5 h-4 w-4 shrink-0 text-gold"
                    aria-hidden="true"
                  />
                  <p className="text-sm leading-relaxed text-warm-white">
                    {item}
                  </p>
                </div>
              ))}
            </div>
          </ScrollReveal>
        </div>
      </section>

      <ScrollReveal>
        <CtaBanner
          title="Ready to begin Stage 01 with an initial enquiry?"
          description="Reach out via our Contact page to discuss your requirements and timeline."
          primaryLabel="Go to Contact"
          secondaryLabel="View Pricing"
          onPrimaryClick={() => onNavigate('contact')}
          onSecondaryClick={() => onNavigate('pricing')}
        />
      </ScrollReveal>
    </div>
  );
}
