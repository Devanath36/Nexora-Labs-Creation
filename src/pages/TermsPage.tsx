import {FileText} from 'lucide-react';
import {TERMS_CLAUSES} from '../data/legalAndFaqContent';
import {BRAND_INFO} from '../data/studioContent';
import type {PageRoute} from '../types/studio';
import {AmbientBackground} from '../components/common/AmbientBackground';
import {CtaBanner} from '../components/common/CtaBanner';
import {ScrollReveal} from '../components/common/ScrollExperience';

interface TermsPageProps {
  onNavigate: (page: PageRoute) => void;
}

export function TermsPage({onNavigate}: TermsPageProps) {
  return (
    <div>
      {/* Page Heading */}
      <section className="relative overflow-hidden border-b border-border-grey bg-obsidian py-16 sm:py-20">
        <AmbientBackground variant="subtle" showGeometric={false} />
        <div className="relative mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl">
            <p className="text-xs font-semibold tracking-wide text-gold">
              Terms &amp; Conditions · {BRAND_INFO.name}
            </p>
            <h1 className="mt-3 font-display text-4xl font-bold tracking-tight text-warm-white sm:text-5xl">
              Terms &amp; Conditions Framework
            </h1>
            <p className="mt-5 text-base leading-relaxed text-soft-grey sm:text-lg">
              Structured overview of service agreements, scope boundaries,
              payment milestones, intellectual property, and responsibilities.
              Specific percentages, refund rules, and formal terms remain
              marked as editable placeholders pending owner approval.
            </p>
          </div>

          {/* Transparent Structural Notice */}
          <div className="mt-8 flex items-start gap-3.5 rounded-2xl border border-gold/40 bg-charcoal p-5 text-warm-white sm:p-6">
            <FileText
              className="mt-0.5 h-5 w-5 shrink-0 text-gold"
              aria-hidden="true"
            />
            <div className="text-sm leading-relaxed">
              <p className="font-display font-bold text-warm-white">
                Draft Structure · Pending Owner Approval
              </p>
              <p className="mt-1 text-soft-grey">
                This page establishes the twelve-part structure for Nexora Labs
                Creation project terms. Final commercial rules, deposit figures,
                refund policies, and legal wording must be reviewed and approved
                by the studio owner prior to formal adoption.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 12 Ordered Terms Sections */}
      <section className="border-b border-border-grey bg-charcoal py-16 sm:py-20">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
          <nav
            aria-label="Terms sections index"
            className="mb-10 rounded-2xl border border-border-grey bg-obsidian/70 p-5"
          >
            <p className="font-mono text-xs font-semibold tracking-wider text-gold uppercase">
              Quick Section Index
            </p>
            <div className="mt-3 grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
              {TERMS_CLAUSES.map((clause) => (
                <a
                  key={`idx-${clause.id}`}
                  href={`#${clause.id}`}
                  className="inline-flex items-baseline gap-2 truncate text-xs text-soft-grey transition-colors hover:text-gold-champagne"
                >
                  <span className="font-mono font-semibold text-gold tabular-nums">
                    {clause.index}.
                  </span>
                  <span className="truncate">{clause.title}</span>
                </a>
              ))}
            </div>
          </nav>

          <div className="space-y-6">
            {TERMS_CLAUSES.map((clause) => (
              <ScrollReveal key={clause.id}>
                <article
                  id={clause.id}
                  className="group relative scroll-mt-24 overflow-hidden rounded-2xl border border-border-grey bg-graphite p-6 transition-colors duration-150 hover:border-gold/55 sm:p-8"
                >
                  <div
                    aria-hidden="true"
                    className="absolute inset-x-0 top-0 h-px origin-left scale-x-0 bg-gradient-to-r from-gold via-gold-champagne to-transparent transition-transform duration-300 group-hover:scale-x-100"
                  />
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h2 className="font-display text-xl font-bold tracking-tight text-warm-white sm:text-2xl">
                      <span className="mr-2.5 font-mono text-sm font-semibold text-gold tabular-nums">
                        {clause.index}.
                      </span>
                      {clause.title}
                    </h2>
                  </div>

                  <p className="mt-3 text-sm leading-relaxed text-soft-grey sm:text-base">
                    {clause.overview}
                  </p>

                  <ul className="mt-5 space-y-2.5 border-t border-border-grey pt-4 text-sm text-warm-white/90">
                    {clause.placeholderItems.map((item) => (
                      <li key={item} className="leading-relaxed">
                        · {item}
                      </li>
                    ))}
                  </ul>

                  <p className="mt-4 border-t border-border-grey/60 pt-3 text-xs font-medium text-gold">
                    {clause.approvalNote}
                  </p>
                </article>
              </ScrollReveal>
            ))}
          </div>
        </div>
      </section>

      <ScrollReveal>
        <CtaBanner
          title="Questions about project terms before getting started?"
          description="Reach out via our Contact page or browse common workflow answers on our FAQ page."
          primaryLabel="Contact Studio"
          secondaryLabel="Read FAQ"
          onPrimaryClick={() => onNavigate('contact')}
          onSecondaryClick={() => onNavigate('faq')}
        />
      </ScrollReveal>
    </div>
  );
}
