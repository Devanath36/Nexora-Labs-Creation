export interface TermsClause {
  index: string;
  id: string;
  title: string;
  overview: string;
  placeholderItems: string[];
  approvalNote: string;
}

export type FaqCategory =
  | 'All'
  | 'Services'
  | 'Pricing'
  | 'Payments'
  | 'Development'
  | 'Project Delivery';

export interface FaqItem {
  id: string;
  category: Exclude<FaqCategory, 'All'>;
  question: string;
  answer: string;
  pendingNote?: string;
}

export const TERMS_CLAUSES: TermsClause[] = [
  {
    index: '01',
    id: 'service-agreements',
    title: 'Service Agreements',
    overview:
      'All projects undertaken by Nexora Labs Creation are governed by a written project scope or proposal agreed upon by both the studio and the client prior to work commencement.',
    placeholderItems: [
      'Accepted agreement format (digital proposal sign-off / email confirmation): [Pending Owner Approval]',
      'Applicable governing terms and business jurisdiction: [Pending Owner Approval]',
    ],
    approvalNote: 'Final legal wording and governing terms pending owner approval.',
  },
  {
    index: '02',
    id: 'project-scope-and-requirements',
    title: 'Project Scope and Requirements',
    overview:
      'Deliverables, features, pages, and technical integrations are defined within the approved project brief before design or engineering begins.',
    placeholderItems: [
      'Requirements freeze checkpoint and change-request threshold: [Pending Owner Approval]',
      'Handling of out-of-scope additions requested mid-project: [Pending Owner Approval]',
    ],
    approvalNote: 'Scope boundary rules pending owner approval.',
  },
  {
    index: '03',
    id: 'pricing-and-payment-terms',
    title: 'Pricing and Payment Terms',
    overview:
      'Project quotes are structured primarily in Indian Rupees (INR ₹), with international currency options configured according to owner-approved rates.',
    placeholderItems: [
      'Accepted domestic (INR) and international payment methods: [Pending Owner Approval]',
      'Invoice payment due window and applicable taxes/GST terms: [Pending Owner Approval]',
    ],
    approvalNote: 'Final pricing schedules and tax/invoicing terms pending owner approval.',
  },
  {
    index: '04',
    id: 'advance-payments-and-milestones',
    title: 'Advance Payments and Milestones',
    overview:
      'Engagements may follow an advance kickoff confirmation and milestone-based payments aligned with verified deliverables.',
    placeholderItems: [
      'Advance / kickoff deposit percentage required to reserve build capacity: [Pending Owner Approval]',
      'Mid-project and pre-launch milestone split percentages: [Pending Owner Approval]',
    ],
    approvalNote: 'Exact deposit and milestone percentages pending owner approval.',
  },
  {
    index: '05',
    id: 'revisions-and-additional-work',
    title: 'Revisions and Additional Work',
    overview:
      'Structured review stages allow clients to request visual or functional refinements aligned with the agreed brief.',
    placeholderItems: [
      'Number of included revision rounds per project phase: [Pending Owner Approval]',
      'Hourly or fixed-scope billing policy for additional feature requests: [Pending Owner Approval]',
    ],
    approvalNote: 'Revision limits and additional work rates pending owner approval.',
  },
  {
    index: '06',
    id: 'project-cancellations',
    title: 'Project Cancellations',
    overview:
      'Either party may request project termination in writing if unforeseen circumstances prevent continuation.',
    placeholderItems: [
      'Notice period and written cancellation procedure: [Pending Owner Approval]',
      'Settlement calculation for work completed prior to cancellation: [Pending Owner Approval]',
    ],
    approvalNote: 'Cancellation terms pending owner approval.',
  },
  {
    index: '07',
    id: 'refund-policy',
    title: 'Refund Policy',
    overview:
      'Eligibility for partial or full refunds depends on the project stage, completed milestones, and third-party costs incurred.',
    placeholderItems: [
      'Non-refundable deposit / completed milestone rules: [Pending Owner Approval]',
      'Refund processing timeline and conditions: [Pending Owner Approval]',
    ],
    approvalNote: 'Final refund policy rules pending owner approval.',
  },
  {
    index: '08',
    id: 'delivery-and-deadlines',
    title: 'Delivery and Deadlines',
    overview:
      'Estimated project timelines depend on agreed scope complexity as well as timely client feedback and content submissions.',
    placeholderItems: [
      'Timeline adjustment rules for delayed client approvals or assets: [Pending Owner Approval]',
      'Final staging sign-off and production launch window: [Pending Owner Approval]',
    ],
    approvalNote: 'Delivery schedule terms pending owner approval.',
  },
  {
    index: '09',
    id: 'intellectual-property-and-ownership',
    title: 'Intellectual Property and Ownership',
    overview:
      'Ownership transfer of custom project deliverables is structured around completion of agreed project payments, excluding third-party open-source or licensed tools.',
    placeholderItems: [
      'Timing of source code and design asset ownership transfer upon final payment: [Pending Owner Approval]',
      'Portfolio showcase rights and reusable studio library licensing: [Pending Owner Approval]',
    ],
    approvalNote: 'IP transfer and portfolio display terms pending owner approval.',
  },
  {
    index: '10',
    id: 'client-responsibilities',
    title: 'Client Responsibilities',
    overview:
      'Successful delivery relies on timely access to required brand materials, copy, third-party account credentials, and milestone feedback.',
    placeholderItems: [
      'Expected client response window for feedback and asset handoff: [Pending Owner Approval]',
      'Responsibility for accuracy and licensing of client-provided media/content: [Pending Owner Approval]',
    ],
    approvalNote: 'Client feedback window terms pending owner approval.',
  },
  {
    index: '11',
    id: 'confidentiality',
    title: 'Confidentiality',
    overview:
      'Non-public business information, credentials, and proprietary project specifications shared during consultation or build are treated with strict care.',
    placeholderItems: [
      'Mutual NDA availability and confidential data retention duration: [Pending Owner Approval]',
      'Credential handling and post-launch access revocation practices: [Pending Owner Approval]',
    ],
    approvalNote: 'Confidentiality and NDA policy details pending owner approval.',
  },
  {
    index: '12',
    id: 'limitation-of-liability',
    title: 'Limitation of Liability',
    overview:
      'This section outlines boundaries regarding indirect damages, third-party hosting or API outages, and post-handoff modifications made outside studio maintenance.',
    placeholderItems: [
      'Liability cap structure and third-party service outage disclaimers: [Pending Owner Approval]',
      'Scope of post-launch warranty or maintenance coverage (if applicable): [Pending Owner Approval]',
    ],
    approvalNote: 'Final liability clauses pending owner review and approval.',
  },
];

export const FAQ_CATEGORIES: FaqCategory[] = [
  'All',
  'Services',
  'Pricing',
  'Payments',
  'Development',
  'Project Delivery',
];

export const FAQ_ITEMS: FaqItem[] = [
  {
    id: 'faq-services',
    category: 'Services',
    question: 'What services does Nexora Labs Creation offer?',
    answer:
      'Nexora Labs Creation offers nine approved service categories: Website Development, Web Application Development, Full-Stack Development, E-Commerce Development, UI/UX Design, AI-Powered Applications, Admin Dashboard Development, API & Backend Services, and Deployment & Cloud Services.',
  },
  {
    id: 'faq-combined-services',
    category: 'Services',
    question: 'Can multiple services be combined into one project?',
    answer:
      'Yes. Clients frequently combine UI/UX Design with Frontend, Full-Stack Development, Admin Dashboards, or Deployment & Cloud Services into a unified engagement tailored to their product goals.',
  },
  {
    id: 'faq-pricing-calculation',
    category: 'Pricing',
    question: 'How is project pricing calculated?',
    answer:
      'Each of our nine services lists an approved INR (₹) starting price on the Pricing and Services pages, with live estimate conversions available in USD, EUR, and GBP. Final quotations depend on project scope, number of screens or workflows, custom UI/UX requirements, backend and database integrations, and deployment complexity.',
  },
  {
    id: 'faq-quotation',
    category: 'Pricing',
    question: 'How do I request a quotation?',
    answer:
      'Click "Request a Quote" on any service card across the Pricing or Services pages, or share your project summary directly on the Contact page. After reviewing your scope and complexity, you will receive an itemized quotation tailored to your build.',
  },
  {
    id: 'faq-payment-methods',
    category: 'Payments',
    question: 'What payment methods are accepted?',
    answer:
      'Payment options are configured to support Indian Rupees (INR ₹) as well as approved international settlement methods for global clients.',
    pendingNote: 'Accepted domestic and international payment gateways are pending owner approval.',
  },
  {
    id: 'faq-advance-payment',
    category: 'Payments',
    question: 'Is an advance payment required?',
    answer:
      'Projects follow milestone-based billing checkpoints beginning with an initial kickoff confirmation payment, followed by staging review and final delivery milestones.',
    pendingNote: 'Exact advance deposit and milestone split percentages are pending owner approval.',
  },
  {
    id: 'faq-start-project',
    category: 'Development',
    question: 'How can I start a project?',
    answer:
      'Submit your project brief using the enquiry form on the Contact page or reach out through the owner-configured direct communication channels once active. We review your request and schedule an initial scope discussion.',
  },
  {
    id: 'faq-technologies',
    category: 'Development',
    question: 'What technologies are used during development?',
    answer:
      'Projects are engineered using modern, maintainable technologies including React, TypeScript, Tailwind CSS, HTML5, Vite, and Node.js / Express for backend APIs—paired with relational or document databases and third-party API integrations as needed.',
  },
  {
    id: 'faq-communication',
    category: 'Development',
    question: 'How will I communicate with the developer?',
    answer:
      'You collaborate directly with the studio owner and lead developer throughout design and development—without agency handoff layers—via structured updates and configured direct contact channels.',
  },
  {
    id: 'faq-timeline',
    category: 'Project Delivery',
    question: 'How long does development take?',
    answer:
      'Development timelines depend on project scope—focused business websites typically finish sooner than custom full-stack web applications or e-commerce platforms—alongside timely client feedback. A realistic schedule is confirmed before kickoff.',
  },
  {
    id: 'faq-changes',
    category: 'Project Delivery',
    question: 'Can I request changes during review?',
    answer:
      'Yes. Dedicated client review and refinement checkpoints allow you to inspect staging builds on desktop and mobile and request adjustments aligned with the agreed scope. Out-of-scope additions can also be scoped cleanly.',
    pendingNote: 'Exact number of included revision rounds is pending owner approval.',
  },
  {
    id: 'faq-delivery',
    category: 'Project Delivery',
    question: 'How is the completed project delivered?',
    answer:
      'Completed builds undergo cross-device responsiveness, accessibility, and production checks prior to deployment, followed by clean handover of source code, deployment setup, and technical documentation.',
    pendingNote: 'Post-launch support duration and warranty terms are pending owner approval.',
  },
];
