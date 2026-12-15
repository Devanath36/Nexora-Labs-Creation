import {useMemo, useState} from 'react';
import {
  ArrowUpRight,
  ExternalLink,
  FolderGit2,
  Globe,
  GraduationCap,
  Linkedin,
  MessageCircle,
  UserRound,
} from 'lucide-react';
import {
  DEVELOPER_PROFILE,
  STUDIO_ABOUT_CONTENT,
} from '../data/aboutContent';
import type {PageRoute} from '../types/studio';
import {AmbientBackground} from '../components/common/AmbientBackground';
import {BrandSymbol} from '../components/common/BrandLogo';
import {CtaBanner} from '../components/common/CtaBanner';
import {ImageWithFallback} from '../components/common/ImageWithFallback';
import {ScrollReveal} from '../components/common/ScrollExperience';
import {SectionHeader} from '../components/common/SectionHeader';

interface AboutPageProps {
  onNavigate: (page: PageRoute) => void;
}

export function AboutPage({onNavigate}: AboutPageProps) {
  const [showPortfolioNote, setShowPortfolioNote] = useState(false);
  const [selectedProjectFilter, setSelectedProjectFilter] = useState('All');

  const studio = STUDIO_ABOUT_CONTENT;
  const profile = DEVELOPER_PROFILE;
  const hasPhoto = Boolean(profile.photo.src.trim());
  const hasPortfolioUrl = Boolean(profile.socialLinks.portfolioUrl.trim());

  const projectFilterOptions = useMemo(() => {
    const preferredOrder = ['Python', 'React', 'AI', 'Full-Stack'];
    const categories = new Set<string>();
    for (const project of profile.projects) {
      for (const category of project.categories) {
        if (category.trim()) {
          categories.add(category.trim());
        }
      }
    }
    const ordered = [
      ...preferredOrder.filter((item) => categories.has(item)),
      ...Array.from(categories).filter((item) => !preferredOrder.includes(item)),
    ];
    return ['All', ...ordered];
  }, [profile.projects]);

  const visibleProjects = useMemo(() => {
    if (selectedProjectFilter === 'All') {
      return profile.projects;
    }
    return profile.projects.filter((project) =>
      project.categories.includes(selectedProjectFilter)
    );
  }, [profile.projects, selectedProjectFilter]);

  return (
    <div>
      {/* SECTION 1: ABOUT NEXORA LABS CREATION */}
      <section className="relative overflow-hidden border-b border-border-grey bg-obsidian py-16 sm:py-20">
        <AmbientBackground variant="subtle" showGeometric={false} />
        <div className="relative mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-end">
            <div className="lg:col-span-8">
              <p className="text-xs font-semibold tracking-wide text-gold">
                {studio.kicker}
              </p>
              <h1 className="mt-3 font-display text-4xl font-bold tracking-tight text-warm-white sm:text-5xl">
                {studio.heading}
              </h1>
              <div className="mt-5 space-y-4 text-base leading-relaxed text-soft-grey sm:text-lg">
                {studio.introduction.map((paragraph) => (
                  <p key={paragraph}>{paragraph}</p>
                ))}
              </div>
            </div>

            <div className="lg:col-span-4">
              <div className="rounded-2xl border border-gold/40 bg-charcoal p-6">
                <div className="mb-4 flex items-center justify-between gap-3">
                  <BrandSymbol tone="primary" className="h-9 w-auto" />
                  <p className="text-xs font-semibold tracking-wide text-gold">
                    Brand Identity
                  </p>
                </div>
                <p className="font-display text-lg font-bold text-warm-white">
                  {studio.brandIdentity.statement}
                </p>
                <p className="mt-2 text-sm text-soft-grey">
                  {studio.brandIdentity.initiative}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Vision, Mission & What We Believe */}
      <section className="border-b border-border-grey bg-charcoal py-16 sm:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <ScrollReveal>
            <div className="grid grid-cols-1 gap-12 lg:grid-cols-12">
              <div className="space-y-6 lg:col-span-5">
                <article className="rounded-2xl border border-border-grey bg-graphite p-6 sm:p-8">
                  <p className="text-xs font-semibold tracking-wide text-gold">
                    Direction
                  </p>
                  <h2 className="mt-2 font-display text-2xl font-bold text-warm-white">
                    {studio.vision.title}
                  </h2>
                  <p className="mt-3 text-sm leading-relaxed text-soft-grey sm:text-base">
                    {studio.vision.description}
                  </p>
                </article>

                <article className="rounded-2xl border border-border-grey bg-graphite p-6 sm:p-8">
                  <p className="text-xs font-semibold tracking-wide text-gold">
                    Purpose
                  </p>
                  <h2 className="mt-2 font-display text-2xl font-bold text-warm-white">
                    {studio.mission.title}
                  </h2>
                  <p className="mt-3 text-sm leading-relaxed text-soft-grey sm:text-base">
                    {studio.mission.description}
                  </p>
                </article>
              </div>

              <div className="lg:col-span-7">
                <p className="text-xs font-semibold tracking-wide text-gold">
                  Core Principles
                </p>
                <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-warm-white sm:text-4xl">
                  {studio.beliefsHeading}
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-soft-grey sm:text-base">
                  Practical principles that guide every interface, codebase, and
                  client collaboration at Nexora Labs Creation.
                </p>

                <ul className="mt-8 divide-y divide-border-grey border-y border-border-grey">
                  {studio.beliefs.map((belief, index) => (
                    <li
                      key={belief}
                      className="flex items-baseline gap-5 py-5"
                    >
                      <span className="font-mono text-xs font-semibold text-gold tabular-nums">
                        {String(index + 1).padStart(2, '0')}
                      </span>
                      <span className="text-sm leading-relaxed text-warm-white sm:text-base">
                        {belief}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </ScrollReveal>
        </div>
      </section>

      {/* Our Approach & Technology Interests */}
      <section className="border-b border-border-grey bg-obsidian py-16 text-warm-white sm:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <ScrollReveal>
            <div className="grid grid-cols-1 gap-12 lg:grid-cols-12">
              <div className="flex flex-col justify-between gap-8 lg:col-span-5">
                <div>
                  <SectionHeader
                    kicker="Workflow Philosophy"
                    title={studio.approachHeading}
                    description={studio.approachSubtitle}
                  />
                </div>

                <div className="border-t border-border-grey pt-6">
                  <p className="text-xs font-semibold tracking-wide text-gold">
                    {studio.technologyInterestsHeading}
                  </p>
                  <p className="mt-3 text-sm leading-relaxed text-soft-grey">
                    {studio.technologyInterests.join(' · ')}
                  </p>
                </div>
              </div>

              <div className="divide-y divide-border-grey border-y border-border-grey lg:col-span-7">
                {studio.approachSteps.map((item) => (
                  <div
                    key={item.step}
                    className="grid grid-cols-1 gap-2 py-5 sm:grid-cols-12 sm:gap-6"
                  >
                    <div className="sm:col-span-1">
                      <span className="font-mono text-xs font-semibold text-gold tabular-nums">
                        {item.step}
                      </span>
                    </div>
                    <div className="sm:col-span-11">
                      <h3 className="font-display text-lg font-bold text-warm-white">
                        {item.title}
                      </h3>
                      <p className="mt-1 text-sm leading-relaxed text-soft-grey">
                        {item.description}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </ScrollReveal>
        </div>
      </section>

      {/* SECTION 2: PERSONAL PROFILE — MEET THE DEVELOPER */}
      <section
        id="meet-the-developer"
        className="border-b border-border-grey bg-charcoal py-16 sm:py-20"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <ScrollReveal>
            <SectionHeader
              kicker={profile.sectionKicker}
              title={profile.sectionHeading}
              description="The independent developer behind Nexora Labs Creation."
            />

            {/* Two-column profile layout on desktop, vertical stack on mobile */}
            <div className="mt-10 grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-stretch">
              {/* Left Column: Editable Profile Photo Placeholder */}
              <div className="lg:col-span-4">
                <div className="flex h-full min-h-80 flex-col justify-between rounded-2xl border border-gold/40 bg-obsidian p-6 sm:p-8">
                  <div className="flex items-center justify-between text-xs text-soft-grey">
                    <span className="font-medium text-gold">
                      Developer Portrait
                    </span>
                    <UserRound
                      className="h-4 w-4 text-gold/80"
                      aria-hidden="true"
                    />
                  </div>

                  {hasPhoto ? (
                    <div className="my-6 aspect-3/4 w-full overflow-hidden rounded-xl border border-gold/40 bg-graphite">
                      <ImageWithFallback
                        src={profile.photo.src}
                        alt={profile.photo.alt}
                        fallbackTitle={profile.name}
                        fallbackSubtitle={profile.role}
                        className="h-full w-full object-cover object-top"
                      />
                    </div>
                  ) : (
                    <div className="my-6 flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-gold/40 bg-graphite/60 px-6 py-10 text-center">
                      <div className="flex h-24 w-24 items-center justify-center rounded-full border border-gold/55 bg-obsidian font-display text-3xl font-bold tracking-tight text-gold">
                        {profile.initials}
                      </div>
                      <p className="mt-5 font-display text-base font-semibold text-warm-white">
                        {profile.photo.placeholderLabel}
                      </p>
                      <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-soft-grey">
                        {profile.photo.placeholderHint}
                      </p>
                    </div>
                  )}

                  <div className="border-t border-border-grey pt-4">
                    <p className="font-display text-base font-bold text-warm-white">
                      {profile.name}
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed text-soft-grey">
                      {profile.role}
                    </p>
                  </div>
                </div>
              </div>

              {/* Right Column: Profile Bio, Education & Connect Links */}
              <div className="lg:col-span-8">
                <div className="flex h-full flex-col justify-between rounded-2xl border border-border-grey bg-obsidian p-6 sm:p-8">
                  <div>
                    <h3 className="font-display text-2xl font-bold tracking-tight text-warm-white sm:text-3xl">
                      {profile.name}
                    </h3>
                    <p className="mt-1.5 text-sm font-semibold text-gold sm:text-base">
                      {profile.role}
                    </p>

                    <div className="mt-5 space-y-4 text-sm leading-relaxed text-soft-grey sm:text-base">
                      {profile.introduction.map((paragraph) => (
                        <p key={paragraph}>{paragraph}</p>
                      ))}
                    </div>

                    {/* Education */}
                    <div className="mt-8 border-t border-border-grey pt-6">
                      <div className="flex items-center gap-2 text-xs font-semibold tracking-wide text-gold">
                        <GraduationCap
                          className="h-4 w-4 shrink-0"
                          aria-hidden="true"
                        />
                        <span>{profile.educationHeading}</span>
                      </div>

                      <dl className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                        {profile.education.map((edu) => (
                          <div
                            key={edu.degree}
                            className="border-t border-border-grey pt-3 sm:border-t-0 sm:pt-0"
                          >
                            <dt className="font-display text-base font-bold text-warm-white">
                              {edu.degree}
                            </dt>
                            <dd className="mt-1 text-sm text-soft-grey">
                              {edu.detail}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  </div>

                  {/* Connect With Me */}
                  <div className="mt-8 border-t border-border-grey pt-6">
                    <p className="text-xs font-semibold tracking-wide text-gold">
                      {profile.connectHeading}
                    </p>
                    <div className="mt-4 flex flex-wrap items-center gap-3">
                      <a
                        href={profile.socialLinks.linkedinUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-gold px-5 py-2.5 text-sm font-semibold text-obsidian transition-colors duration-150 hover:bg-gold-champagne focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold whitespace-nowrap shrink-0"
                      >
                        <Linkedin className="h-4 w-4" aria-hidden="true" />
                        <span>LinkedIn</span>
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>

                      <a
                        href={profile.socialLinks.githubUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-gold bg-transparent px-5 py-2.5 text-sm font-semibold text-warm-white transition-colors duration-150 hover:border-gold-champagne hover:bg-graphite hover:text-gold-champagne focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold whitespace-nowrap shrink-0"
                      >
                        <FolderGit2 className="h-4 w-4" aria-hidden="true" />
                        <span>GitHub</span>
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>

                      <a
                        href={profile.socialLinks.whatsappChannelUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-gold bg-transparent px-5 py-2.5 text-sm font-semibold text-warm-white transition-colors duration-150 hover:border-gold-champagne hover:bg-graphite hover:text-gold-champagne focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold whitespace-nowrap shrink-0"
                      >
                        <MessageCircle
                          className="h-4 w-4 text-gold"
                          aria-hidden="true"
                        />
                        <span>WhatsApp Channel</span>
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>

                      {hasPortfolioUrl ? (
                        <a
                          href={profile.socialLinks.portfolioUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-gold/75 bg-transparent px-5 py-2.5 text-sm font-semibold text-warm-white transition-colors duration-150 hover:border-gold-champagne hover:bg-graphite hover:text-gold-champagne focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold whitespace-nowrap shrink-0"
                        >
                          <Globe className="h-4 w-4" aria-hidden="true" />
                          <span>Personal Portfolio</span>
                          <ExternalLink
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                        </a>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setShowPortfolioNote((prev) => !prev)}
                          aria-expanded={showPortfolioNote}
                          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-gold/75 bg-transparent px-5 py-2.5 text-sm font-semibold text-warm-white transition-colors duration-150 hover:border-gold-champagne hover:bg-graphite hover:text-gold-champagne focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Globe className="h-4 w-4 text-gold" aria-hidden="true" />
                          <span>Personal Portfolio</span>
                        </button>
                      )}
                    </div>

                    {!hasPortfolioUrl && showPortfolioNote && (
                      <p className="mt-3 text-xs leading-relaxed text-soft-grey">
                        {profile.socialLinks.portfolioPlaceholderNote}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </ScrollReveal>
        </div>
      </section>

      {/* Technical Skills & Selected Projects */}
      <section className="border-b border-border-grey bg-obsidian py-16 sm:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          {/* Technical Skills & Tools */}
          <ScrollReveal>
            <SectionHeader
              kicker="Capabilities & Tools"
              title={profile.skillsHeading}
              description={profile.skillsSubtitle}
            />

            <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {profile.skillGroups.map((group) => (
                <article
                  key={group.category}
                  className="group relative overflow-hidden rounded-2xl border border-border-grey bg-charcoal p-6 transition-[border-color,background-color] duration-200 hover:border-gold/65 hover:bg-graphite/60"
                >
                  <div
                    aria-hidden="true"
                    className="absolute inset-x-0 top-0 h-px origin-left scale-x-0 bg-gradient-to-r from-gold via-gold-champagne to-transparent transition-transform duration-300 group-hover:scale-x-100"
                  />
                  <h3 className="font-display text-lg font-bold text-gold">
                    {group.category}
                  </h3>
                  <ul className="mt-4 divide-y divide-border-grey border-t border-border-grey">
                    {group.items.map((skill) => (
                      <li
                        key={skill}
                        className="py-2.5 text-sm font-medium text-warm-white"
                      >
                        {skill}
                      </li>
                    ))}
                  </ul>
                </article>
              ))}
            </div>
          </ScrollReveal>

          {/* Selected Projects */}
          <ScrollReveal delay={0.05}>
            <div className="mt-20 border-t border-border-grey pt-16">
              <SectionHeader
                kicker="Editable Showcase"
                title={profile.projectsHeading}
                description={profile.projectsSubtitle}
              />

              <div className="mt-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div
                  role="group"
                  aria-label="Filter selected projects by technology or domain"
                  className="inline-flex flex-wrap items-center gap-1 self-start rounded-xl border border-border-grey bg-charcoal p-1"
                >
                  {projectFilterOptions.map((category) => {
                    const isActive = selectedProjectFilter === category;
                    return (
                      <button
                        key={category}
                        type="button"
                        aria-pressed={isActive}
                        onClick={() => setSelectedProjectFilter(category)}
                        className={`min-h-10 rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold ${
                          isActive
                            ? 'bg-gold text-obsidian'
                            : 'text-soft-grey hover:text-warm-white'
                        }`}
                      >
                        {category}
                      </button>
                    );
                  })}
                </div>

                <p
                  aria-live="polite"
                  className="text-xs font-medium text-soft-grey tabular-nums"
                >
                  Showing {visibleProjects.length} of {profile.projects.length}{' '}
                  {profile.projects.length === 1 ? 'project' : 'projects'}
                </p>
              </div>

              <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2">
                {visibleProjects.map((project) => {
                  const hasProjectUrl = Boolean(project.projectUrl?.trim());
                  const hasRepoUrl = Boolean(project.repoUrl?.trim());

                  return (
                    <article
                      key={project.id}
                      className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-border-grey bg-charcoal p-6 transition-[transform,box-shadow,border-color,background-color] duration-200 ease-out hover:-translate-y-0.5 hover:border-gold/70 hover:bg-graphite/80 hover:shadow-[0_18px_40px_-10px_rgba(0,0,0,0.8)]"
                    >
                      <div
                        aria-hidden="true"
                        className="absolute inset-x-0 top-0 h-px origin-left scale-x-0 bg-gradient-to-r from-gold via-gold-champagne to-transparent transition-transform duration-300 group-hover:scale-x-100"
                      />
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-medium text-soft-grey">
                            <span className="font-mono font-semibold text-gold tabular-nums">
                              {project.index}
                            </span>
                            <span
                              className="mx-2 text-border-grey"
                              aria-hidden="true"
                            >
                              ·
                            </span>
                            <span>{project.focusArea}</span>
                          </p>
                          <ArrowUpRight
                            className="h-4 w-4 text-gold/60 transition-all duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-gold-champagne"
                            aria-hidden="true"
                          />
                        </div>

                        <h3 className="mt-3 font-display text-xl font-bold text-warm-white transition-colors duration-200 group-hover:text-gold-champagne">
                          {project.title}
                        </h3>

                        <p className="mt-3 text-sm leading-relaxed text-soft-grey">
                          {project.description}
                        </p>
                      </div>

                      <div className="mt-6 border-t border-border-grey pt-4">
                        {hasProjectUrl || hasRepoUrl ? (
                          <div className="flex flex-wrap items-center gap-4 text-xs font-semibold">
                            {hasProjectUrl && (
                              <a
                                href={project.projectUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex min-h-9 items-center gap-1.5 text-gold transition-colors hover:text-gold-champagne hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
                              >
                                <span>Live Preview</span>
                                <ExternalLink
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                              </a>
                            )}
                            {hasRepoUrl && (
                              <a
                                href={project.repoUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex min-h-9 items-center gap-1.5 text-warm-white transition-colors hover:text-gold-champagne hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
                              >
                                <span>Source Code</span>
                                <ExternalLink
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                              </a>
                            )}
                          </div>
                        ) : (
                          <p className="text-xs text-soft-grey">
                            Project link editable in profile configuration
                          </p>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          </ScrollReveal>
        </div>
      </section>

      <ScrollReveal>
        <CtaBanner
          title="Have a project or collaboration in mind?"
          description="Explore our services, review transparent starting pricing, or reach out directly to discuss your idea."
          primaryLabel="Contact Us"
          secondaryLabel="Explore Services"
          onPrimaryClick={() => onNavigate('contact')}
          onSecondaryClick={() => onNavigate('services')}
        />
      </ScrollReveal>
    </div>
  );
}
