import {useMemo, useState} from 'react';
import {ChevronDown, Search, X} from 'lucide-react';
import {
  FAQ_CATEGORIES,
  FAQ_ITEMS,
  type FaqCategory,
  type FaqItem,
} from '../data/legalAndFaqContent';
import type {NavigationOptions, PageRoute} from '../types/studio';
import {AmbientBackground} from '../components/common/AmbientBackground';
import {CtaBanner} from '../components/common/CtaBanner';
import {ScrollReveal} from '../components/common/ScrollExperience';

interface FaqPageProps {
  onNavigate: (page: PageRoute, options?: NavigationOptions) => void;
}

const SECTION_ORDER: Exclude<FaqCategory, 'All'>[] = [
  'Services',
  'Pricing',
  'Payments',
  'Development',
  'Project Delivery',
];

export function FaqPage({onNavigate}: FaqPageProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<FaqCategory>('All');
  const [openIds, setOpenIds] = useState<Record<string, boolean>>({
    [FAQ_ITEMS[0].id]: true,
  });

  const searchKeywords = useMemo(
    () =>
      Array.from(
        new Set(
          searchQuery
            .trim()
            .toLowerCase()
            .split(/\s+/)
            .filter(Boolean)
        )
      ),
    [searchQuery]
  );

  const hasSearchQuery = searchKeywords.length > 0;

  const matchesKeywords = (item: FaqItem, keywords: string[]) => {
    if (keywords.length === 0) return true;
    const searchable = [
      item.question,
      item.answer,
      item.category,
      item.pendingNote ?? '',
    ]
      .join(' ')
      .toLowerCase();
    return keywords.every((kw) => searchable.includes(kw));
  };

  const filteredFaqs = useMemo(
    () =>
      FAQ_ITEMS.filter((item) => {
        const matchesCategory =
          selectedCategory === 'All' || item.category === selectedCategory;
        if (!matchesCategory) return false;
        return matchesKeywords(item, searchKeywords);
      }),
    [searchKeywords, selectedCategory]
  );

  const allCategoryMatchCount = useMemo(() => {
    if (!hasSearchQuery || selectedCategory === 'All') return 0;
    return FAQ_ITEMS.filter((item) => matchesKeywords(item, searchKeywords))
      .length;
  }, [hasSearchQuery, selectedCategory, searchKeywords]);

  const groupedFaqs = useMemo(() => {
    const sections =
      selectedCategory === 'All' ? SECTION_ORDER : [selectedCategory];
    return sections
      .map((category) => ({
        category,
        items: filteredFaqs.filter((item) => item.category === category),
      }))
      .filter((group) => group.items.length > 0);
  }, [filteredFaqs, selectedCategory]);

  const [searchCollapsedIds, setSearchCollapsedIds] = useState<
    Record<string, boolean>
  >({});

  const isItemOpen = (id: string) =>
    hasSearchQuery ? !searchCollapsedIds[id] : Boolean(openIds[id]);

  const toggleItem = (id: string) => {
    if (hasSearchQuery) {
      setSearchCollapsedIds((prev) => ({...prev, [id]: !prev[id]}));
    } else {
      setOpenIds((prev) => ({...prev, [id]: !prev[id]}));
    }
  };

  const allExpanded =
    filteredFaqs.length > 0 && filteredFaqs.every((item) => isItemOpen(item.id));

  const toggleAllVisible = () => {
    const nextState = !allExpanded;
    if (hasSearchQuery) {
      const updated: Record<string, boolean> = {...searchCollapsedIds};
      filteredFaqs.forEach((item) => {
        updated[item.id] = !nextState;
      });
      setSearchCollapsedIds(updated);
    } else {
      const updated: Record<string, boolean> = {...openIds};
      filteredFaqs.forEach((item) => {
        updated[item.id] = nextState;
      });
      setOpenIds(updated);
    }
  };

  const handleSearchChange = (value: string) => {
    setSearchQuery(value);
    setSearchCollapsedIds({});
  };

  const resetFilters = () => {
    setSearchQuery('');
    setSearchCollapsedIds({});
    setSelectedCategory('All');
  };

  const highlightRegex = useMemo(() => {
    if (searchKeywords.length === 0) return null;
    const escaped = searchKeywords
      .slice()
      .sort((a, b) => b.length - a.length)
      .map((kw) => kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    return new RegExp(`(${escaped.join('|')})`, 'gi');
  }, [searchKeywords]);

  const highlightMatches = (text: string) => {
    if (!highlightRegex) return text;
    const parts = text.split(highlightRegex);
    return parts.map((part, idx) =>
      idx % 2 === 1 ? (
        <mark
          key={`${idx}-${part}`}
          className="rounded-sm bg-gold/30 px-1 py-0.5 font-semibold text-gold-champagne ring-1 ring-gold/45"
        >
          {part}
        </mark>
      ) : (
        part
      )
    );
  };

  const renderAccordionCard = (item: FaqItem) => {
    const isOpen = isItemOpen(item.id);
    const panelId = `${item.id}-panel`;
    return (
      <article
        key={item.id}
        className="rounded-2xl border border-border-grey bg-graphite transition-colors duration-150 hover:border-gold/60"
      >
        <h3>
          <button
            type="button"
            aria-expanded={isOpen}
            aria-controls={panelId}
            onClick={() => toggleItem(item.id)}
            className="flex w-full items-center justify-between gap-4 rounded-2xl px-6 py-5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold cursor-pointer"
          >
            <span className="font-display text-lg font-bold text-warm-white">
              {highlightMatches(item.question)}
            </span>
            <ChevronDown
              className={`h-5 w-5 shrink-0 text-gold transition-transform duration-200 ${
                isOpen ? 'rotate-180' : 'rotate-0'
              }`}
              aria-hidden="true"
            />
          </button>
        </h3>

        {isOpen && (
          <div
            id={panelId}
            className="border-t border-border-grey px-6 pt-4 pb-6 text-sm leading-relaxed text-soft-grey sm:text-base"
          >
            <p>{highlightMatches(item.answer)}</p>
            {item.pendingNote && (
              <p className="mt-3 text-xs font-medium text-gold">
                Note: {highlightMatches(item.pendingNote)}
              </p>
            )}
          </div>
        )}
      </article>
    );
  };

  return (
    <div>
      {/* Header + Search + Category Filter */}
      <section className="relative overflow-hidden border-b border-border-grey bg-obsidian py-16 sm:py-20">
        <AmbientBackground variant="subtle" showGeometric={false} />
        <div className="relative mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl">
            <p className="text-xs font-semibold tracking-wide text-gold">
              Frequently Asked Questions
            </p>
            <h1 className="mt-3 font-display text-4xl font-bold tracking-tight text-warm-white sm:text-5xl">
              Clear answers across Services, Pricing, Payments, Development, and
              Project Delivery.
            </h1>
            <p className="mt-5 text-base leading-relaxed text-soft-grey sm:text-lg">
              Browse questions by topic or type any keywords below to filter
              answers in real time. Policies tied to commercial figures, payment
              methods, or deposit splits remain clearly marked pending owner
              approval.
            </p>
          </div>

          <div className="mt-8 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            {/* Real-Time Keyword Search Box */}
            <div className="relative w-full lg:max-w-md">
              <label htmlFor="faq-search" className="sr-only">
                Search frequently asked questions by keyword
              </label>
              <Search
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-soft-grey"
                aria-hidden="true"
              />
              <input
                id="faq-search"
                type="search"
                value={searchQuery}
                onChange={(e) => handleSearchChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape' && searchQuery) {
                    e.preventDefault();
                    handleSearchChange('');
                  }
                }}
                placeholder="Search keywords (e.g., React API, pricing INR, payment)..."
                aria-describedby="faq-search-status"
                className="block w-full rounded-xl border border-border-grey bg-charcoal py-2.5 pr-10 pl-10 text-sm text-warm-white placeholder:text-soft-grey/70 focus:border-gold focus:outline-2 focus-visible:outline-offset-0 focus:outline-gold/60 [&::-webkit-search-cancel-button]:hidden"
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Clear search query"
                  onClick={() => handleSearchChange('')}
                  className="absolute top-1/2 right-2.5 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-soft-grey hover:text-warm-white cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            {/* Category Filter Buttons */}
            <div
              role="group"
              aria-label="Filter FAQs by category"
              className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-border-grey bg-charcoal p-1"
            >
              {FAQ_CATEGORIES.map((category) => {
                const isActive = selectedCategory === category;
                return (
                  <button
                    key={category}
                    type="button"
                    onClick={() => setSelectedCategory(category)}
                    className={`min-h-10 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold ${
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
          </div>
        </div>
      </section>

      {/* Categorized Expandable Accordion Sections */}
      <section className="border-b border-border-grey bg-charcoal py-16 sm:py-20">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
          <div className="mb-8 flex flex-wrap items-center justify-between gap-4 border-b border-border-grey pb-4">
            <p
              id="faq-search-status"
              role="status"
              aria-live="polite"
              className="text-xs font-medium text-soft-grey tabular-nums"
            >
              Showing {filteredFaqs.length} of {FAQ_ITEMS.length} questions
              {hasSearchQuery ? ` matching "${searchQuery.trim()}"` : ''}
            </p>
            {filteredFaqs.length > 0 && (
              <button
                type="button"
                onClick={toggleAllVisible}
                className="text-xs font-semibold text-gold transition-colors hover:text-gold-champagne cursor-pointer"
              >
                {allExpanded ? 'Collapse all' : 'Expand all'}
              </button>
            )}
          </div>

          {groupedFaqs.length === 0 ? (
            <div className="rounded-2xl border border-border-grey bg-graphite p-8 text-center">
              <p className="font-display text-lg font-bold text-warm-white">
                No matching questions found
              </p>
              <p className="mt-2 text-sm text-soft-grey">
                Try another keyword or clear your active filters.
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                {allCategoryMatchCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedCategory('All')}
                    className="inline-flex min-h-10 items-center justify-center rounded-lg border border-gold bg-obsidian px-5 py-2 text-xs font-semibold text-gold transition-colors hover:bg-charcoal cursor-pointer"
                  >
                    Show {allCategoryMatchCount}{' '}
                    {allCategoryMatchCount === 1 ? 'match' : 'matches'} across
                    all categories
                  </button>
                )}
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex min-h-10 items-center justify-center rounded-lg bg-gold px-5 py-2 text-xs font-semibold text-obsidian transition-colors hover:bg-gold-champagne cursor-pointer"
                >
                  Reset Filters
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-12">
              {groupedFaqs.map((group, groupIdx) => (
                <div key={group.category}>
                  <div className="mb-4 flex items-baseline justify-between gap-4">
                    <h2 className="font-display text-xl font-bold tracking-tight text-warm-white sm:text-2xl">
                      <span className="mr-2.5 font-mono text-sm font-semibold text-gold tabular-nums">
                        {String(groupIdx + 1).padStart(2, '0')}
                      </span>
                      {highlightMatches(group.category)}
                    </h2>
                    <span className="text-xs font-medium text-soft-grey tabular-nums">
                      {group.items.length}{' '}
                      {group.items.length === 1 ? 'question' : 'questions'}
                    </span>
                  </div>
                  <div className="space-y-3.5">
                    {group.items.map(renderAccordionCard)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      <ScrollReveal>
        <CtaBanner
          title="Still have a question about your project?"
          description="Send us a message on the Contact page or review our Terms & Conditions framework."
          primaryLabel="Contact Studio"
          secondaryLabel="Terms & Conditions"
          onPrimaryClick={() => onNavigate('contact')}
          onSecondaryClick={() => onNavigate('terms')}
        />
      </ScrollReveal>
    </div>
  );
}
