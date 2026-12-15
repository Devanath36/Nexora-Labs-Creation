import {CURRENCY_OPTIONS, PRICING_CONFIG} from '../config/pricingConfig';
import type {
  OwnerContactConfig,
  PackageTier,
  ProjectCaseStudy,
  ServiceItem,
  ServicePricingItem,
  ValuePillar,
  WorkflowStage,
} from '../types/studio';

export {CURRENCY_OPTIONS};

export const BRAND_INFO = {
  name: 'Nexora Labs Creation',
  tagline: 'Design. Develop. Deliver.',
  affiliation: 'A D Hub Studios Initiative',
  locationNote: 'Remote-First Freelance Studio · Working Worldwide',
};

export const OWNER_CONTACT_CONFIG: OwnerContactConfig = {
  phone: '6380866798',
  whatsappNumber: '916380866798',
  whatsappChannelUrl: 'https://whatsapp.com/channel/0029Vb9XH5M35fLpgGlcsw1V',
  email: 'Devanathdevanath36@gmail.com',
};

export const SERVICES: ServiceItem[] = [
  {
    id: 'website-development',
    index: '01',
    title: 'Website Development',
    category: 'Web & Full-Stack',
    startingPriceInr: PRICING_CONFIG.baseInrPrices['website-development'],
    shortSummary:
      'Responsive business websites built for fast loading, clear messaging, and reliable lead capture.',
    description:
      'Custom company websites, landing pages, and multi-page digital presences engineered with semantic HTML, clean visual hierarchy, and maintainable code so your brand communicates clearly on every screen.',
    deliverables: [
      'Responsive desktop, tablet & mobile layout architecture',
      'Technical SEO metadata & OpenGraph configuration',
      'Validated enquiry forms & structured navigation',
      'Production build & deployment setup',
    ],
    technologies: ['React', 'TypeScript', 'Tailwind CSS', 'HTML5 / Vite'],
    scopeNote:
      'Covers information architecture, responsive page builds, metadata setup, and production deployment.',
    idealFor: 'Growing businesses, studios, and B2B service providers',
    imageUrl: '/src/assets/images/project_corporate_web_1796919217580.jpg',
    imageAlt: 'Monitor and tablet showing a structured corporate website layout',
    featuredOnHome: true,
  },
  {
    id: 'web-application-development',
    index: '02',
    title: 'Web Application Development',
    category: 'Web & Full-Stack',
    startingPriceInr: PRICING_CONFIG.baseInrPrices['web-application-development'],
    shortSummary:
      'Interactive browser-based software, client portals, and workflow tools engineered with React and TypeScript.',
    description:
      'Modern single-page and multi-view web applications designed around real operational workflows—featuring predictable state management, accessible forms, dynamic filtering, and responsive interface components.',
    deliverables: [
      'Modular React + TypeScript application codebase',
      'Interactive workflows, state logic & form validation',
      'WCAG AA contrast and keyboard accessibility support',
      'API consumption & error handling states',
    ],
    technologies: ['React 19', 'TypeScript', 'Tailwind CSS', 'Motion'],
    scopeNote:
      'Covers interactive application UI, client-side routing, state architecture, and API integration.',
    idealFor: 'Startups and teams building interactive web software or portals',
    imageUrl: '/src/assets/images/service_web_application_1796922370258.jpg',
    imageAlt: 'Laptop displaying an interactive web application workflow interface',
    featuredOnHome: true,
  },
  {
    id: 'full-stack-development',
    index: '03',
    title: 'Full-Stack Development',
    category: 'Web & Full-Stack',
    startingPriceInr: PRICING_CONFIG.baseInrPrices['full-stack-development'],
    shortSummary:
      'Complete end-to-end web platforms spanning frontend interfaces, server APIs, databases, and deployment.',
    description:
      'Unified product engineering connecting responsive user interfaces with structured backend logic, relational or document databases, authentication, and production hosting.',
    deliverables: [
      'Frontend UI & modular server-side API routes',
      'Database schema modeling & data validation',
      'Authentication & role-based access control',
      'Production deployment & technical handoff',
    ],
    technologies: ['React', 'TypeScript', 'Node.js / Express', 'PostgreSQL / Firestore'],
    scopeNote:
      'Covers end-to-end architecture from user interface and server logic to database persistence and launch.',
    idealFor:
      'Businesses launching complete SaaS products or custom operational systems',
    imageUrl: '/src/assets/images/service_fullstack_eng_1796922370567.jpg',
    imageAlt: 'Dual-monitor developer workstation showing TypeScript code and system architecture',
    featuredOnHome: true,
  },
  {
    id: 'ecommerce-development',
    index: '04',
    title: 'E-Commerce Development',
    category: 'Design & Commerce',
    startingPriceInr: PRICING_CONFIG.baseInrPrices['ecommerce-development'],
    shortSummary:
      'Conversion-focused online storefronts with clean product catalogs, cart state, and checkout flows.',
    description:
      'Tailored e-commerce experiences built for fast product discovery, clear variant selection, streamlined cart management, and reliable payment gateway integration.',
    deliverables: [
      'Product catalog, category filtering & variant selection',
      'Shopping cart state & multi-step checkout flow',
      'Payment gateway & order confirmation hooks',
      'Mobile-first product merchandising layouts',
    ],
    technologies: ['React', 'TypeScript', 'Payment Gateway APIs', 'Tailwind CSS'],
    scopeNote:
      'Covers storefront UI, catalog & product detail views, cart workflow, and checkout integration.',
    idealFor: 'Independent retail brands and D2C product launches',
    imageUrl: '/src/assets/images/project_commerce_platform_1796919215258.jpg',
    imageAlt: 'Laptop displaying a clean minimalist e-commerce storefront on a stone desk',
    featuredOnHome: true,
  },
  {
    id: 'ui-ux-design',
    index: '05',
    title: 'UI/UX Design',
    category: 'Design & Commerce',
    startingPriceInr: PRICING_CONFIG.baseInrPrices['ui-ux-design'],
    shortSummary:
      'Structured user flows, wireframes, and cohesive design systems tailored to real user tasks.',
    description:
      'Interface design grounded in clear information hierarchy and practical usability—from user journey mapping and low-fidelity wireframes to cohesive typography, color systems, and developer-ready layouts.',
    deliverables: [
      'Information architecture & user flow mapping',
      'Structured wireframes & responsive page layouts',
      'Reusable typography, color & spacing tokens',
      'Interactive prototype review rounds',
    ],
    technologies: ['Design Systems', 'Responsive Grids', 'WCAG AA Standards', 'Prototyping'],
    scopeNote:
      'Covers discovery wireframing, visual design direction, component systems, and implementation specs.',
    idealFor: 'Teams validating a new product or modernizing an existing interface',
    imageUrl: '/src/assets/images/service_uiux_design_1796922371010.jpg',
    imageAlt: 'Drawing tablet and monitor displaying UI wireframes, typography scale, and color swatches',
    featuredOnHome: true,
  },
  {
    id: 'ai-powered-applications',
    index: '06',
    title: 'AI-Powered Applications',
    category: 'AI, Data & Cloud',
    startingPriceInr: PRICING_CONFIG.baseInrPrices['ai-powered-applications'],
    shortSummary:
      'Practical AI-enabled web workflows, document processing tools, and smart assistants built safely.',
    description:
      'Custom web applications integrating modern AI models via secure server-side APIs for structured summarization, intelligent search, workflow automation, and guided user experiences.',
    deliverables: [
      'Secure server-side AI API integration & proxy routes',
      'Structured prompt & schema-validated response pipelines',
      'Responsive UI for streaming or interactive outputs',
      'Guardrails, rate limiting & fallback handling',
    ],
    technologies: ['TypeScript', 'Gemini / LLM SDKs', 'Node.js APIs', 'Structured JSON'],
    scopeNote:
      'Covers AI workflow design, server-side API integration, structured output handling, and frontend UX.',
    idealFor: 'Businesses automating analysis, content workflows, or smart customer tools',
    imageUrl: '/src/assets/images/service_ai_applications_1796922370584.jpg',
    imageAlt: 'Workstation monitor displaying an intelligent workflow and document analysis interface',
    featuredOnHome: false,
  },
  {
    id: 'admin-dashboard-development',
    index: '07',
    title: 'Admin Dashboard Development',
    category: 'AI, Data & Cloud',
    startingPriceInr: PRICING_CONFIG.baseInrPrices['admin-dashboard-development'],
    shortSummary:
      'Internal operational consoles for managing client enquiries, records, orders, and reporting.',
    description:
      'Purpose-built back-office consoles featuring structured data tables, status workflows, role-aware views, and clean operational summaries so teams can act on live records efficiently.',
    deliverables: [
      'Structured CRUD tables with filtering & search',
      'Enquiry, order, or request status workflows',
      'Role-aware access views & validated forms',
      'Operational summaries & export-ready tables',
    ],
    technologies: ['React', 'TypeScript', 'Tailwind CSS', 'REST / DB Adapters'],
    scopeNote:
      'Covers internal console UI, data table workflows, status controls, and backend integration layers.',
    idealFor: 'Service businesses and platforms managing growing operational data',
    imageUrl: '/src/assets/images/project_admin_analytics_1796919215915.jpg',
    imageAlt: 'Frameless desktop display showing a structured enterprise admin dashboard',
    featuredOnHome: true,
  },
  {
    id: 'api-backend-services',
    index: '08',
    title: 'API & Backend Services',
    category: 'AI, Data & Cloud',
    startingPriceInr: PRICING_CONFIG.baseInrPrices['api-backend-services'],
    shortSummary:
      'Structured REST APIs, database integrations, authentication, and third-party service connectors.',
    description:
      'Dependable server-side engineering focused on clean endpoint design, parameterized database queries, secure credential handling, and third-party API integrations.',
    deliverables: [
      'RESTful API endpoints with schema validation',
      'Database integration & query optimization',
      'Authentication, session & access control checks',
      'Third-party webhook & service connectors',
    ],
    technologies: ['Node.js', 'Express', 'TypeScript', 'PostgreSQL / REST'],
    scopeNote:
      'Covers server route engineering, database persistence, authentication logic, and external API wiring.',
    idealFor: 'Web and mobile applications requiring a clean, dependable backend layer',
    imageUrl: '/src/assets/images/service_api_backend_1796922370949.jpg',
    imageAlt: 'Ultrawide monitor displaying structured API documentation, JSON schema, and database diagrams',
    featuredOnHome: false,
  },
  {
    id: 'deployment-cloud-services',
    index: '09',
    title: 'Deployment & Cloud Services',
    category: 'AI, Data & Cloud',
    startingPriceInr: PRICING_CONFIG.baseInrPrices['deployment-cloud-services'],
    shortSummary:
      'Production build pipelines, cloud hosting setup, custom domains, HTTPS, and environment hygiene.',
    description:
      'Reliable launch engineering taking your codebase from local development to production—configuring cloud hosting, environment variables, custom DNS/SSL, and clean release workflows.',
    deliverables: [
      'Production build & environment configuration',
      'Cloud hosting & custom domain / HTTPS setup',
      'Environment secret separation & server checks',
      'Deployment documentation & handover guide',
    ],
    technologies: ['Cloud Run / Vercel', 'Vite Build', 'DNS / SSL', 'Git Workflows'],
    scopeNote:
      'Covers production environment setup, build verification, domain/SSL routing, and release documentation.',
    idealFor: 'Teams launching new applications or stabilizing production deployments',
    imageUrl: '/src/assets/images/service_cloud_deployment_1796922371309.jpg',
    imageAlt: 'Laptop displaying cloud deployment pipelines, build logs, and region checks',
    featuredOnHome: false,
  },
];

export const FEATURED_PROJECTS: ProjectCaseStudy[] = [
  {
    id: 'atelier-commerce-storefront',
    title: 'Minimalist Retail Storefront & Catalog System',
    category: 'E-Commerce',
    clientLabel: 'Sample Case Study · D2C Homeware',
    summary:
      'A fast, editorial product catalog and streamlined checkout architecture designed to reduce friction on mobile and desktop.',
    challenge:
      'Sample brief: Replace a cluttered multi-page catalog with a clean, scannable shopping flow that highlights product photography and variant options.',
    solution:
      'Built a modular storefront layout with instant category filtering, slide-over cart management, and structured product specification blocks.',
    deliverySummary:
      'Delivered responsive catalog views, cart state architecture, and checkout integration hooks.',
    deliverables: [
      'Responsive storefront & product detail system',
      'Category filtering & cart state management',
      'Checkout-ready integration architecture',
    ],
    stack: ['React', 'TypeScript', 'Tailwind CSS', 'Payment APIs'],
    imageUrl: '/src/assets/images/project_commerce_platform_1796919215258.jpg',
    imageAlt: 'Laptop displaying a clean minimalist e-commerce storefront on a stone surface',
    testimonialSample: {
      quote:
        'Sample placeholder: "Moving from a fragmented template to a clean, mobile-first storefront made product browsing and checkout noticeably smoother for our shoppers."',
      authorPlaceholder: 'Client Name (Editable Sample)',
      rolePlaceholder: 'Director · D2C Retail Brand (Placeholder)',
      isEditablePlaceholder: true,
    },
    isSampleShowcase: true,
    featuredOnHome: true,
  },
  {
    id: 'operations-enquiry-console',
    title: 'Client Operations & Enquiry Admin Console',
    category: 'Dashboards',
    clientLabel: 'Sample Case Study · Service Operations',
    summary:
      'A unified internal dashboard built to track incoming project enquiries, review status stages, and coordinate delivery milestones.',
    challenge:
      'Sample brief: Consolidate scattered email requests and spreadsheets into a single structured workspace for intake and project tracking.',
    solution:
      'Engineered an accessible table-first admin interface with status filters, structured client records, and clean summary views ready for API persistence.',
    deliverySummary:
      'Delivered role-ready admin views, enquiry triage workflows, and modular API adapters.',
    deliverables: [
      'Role-ready admin layout & enquiry queue',
      'Status workflow & filterable data tables',
      'API-ready TypeScript data layer',
    ],
    stack: ['React', 'TypeScript', 'Node.js', 'Database Ready'],
    imageUrl: '/src/assets/images/project_admin_analytics_1796919215915.jpg',
    imageAlt: 'Desktop monitor displaying a structured enterprise admin dashboard interface',
    testimonialSample: {
      quote:
        'Sample placeholder: "Replacing manual spreadsheets with a dedicated enquiry and status dashboard gave our team instant visibility across active client requests."',
      authorPlaceholder: 'Client Name (Editable Sample)',
      rolePlaceholder: 'Operations Lead · B2B Services (Placeholder)',
      isEditablePlaceholder: true,
    },
    isSampleShowcase: true,
    featuredOnHome: true,
  },
  {
    id: 'corporate-design-system-web',
    title: 'B2B Engineering Company Website & Design System',
    category: 'Websites',
    clientLabel: 'Sample Case Study · B2B Technology',
    summary:
      'A multi-page corporate web presence anchored by a reusable component library, clear service breakdowns, and validated lead capture.',
    challenge:
      'Sample brief: Present complex technical services in plain language while maintaining strict layout consistency across marketing pages.',
    solution:
      'Created a documented UI token system paired with responsive page templates, technical SEO metadata, and an interactive project scoping form.',
    deliverySummary:
      'Delivered documented UI components, responsive page templates, and validated lead capture.',
    deliverables: [
      'Brand-aligned UI/UX design system',
      'Multi-page responsive marketing site',
      'Validated lead enquiry workflow',
    ],
    stack: ['React', 'TypeScript', 'Tailwind CSS', 'Motion'],
    imageUrl: '/src/assets/images/project_corporate_web_1796919217580.jpg',
    imageAlt: 'Monitor and tablet showing a structured corporate website design system and wireframes',
    testimonialSample: {
      quote:
        'Sample placeholder: "Having a cohesive design system and clean TypeScript codebase meant our internal team could ship new pages quickly without layout regressions."',
      authorPlaceholder: 'Client Name (Editable Sample)',
      rolePlaceholder: 'Product Director · Technology Studio (Placeholder)',
      isEditablePlaceholder: true,
    },
    isSampleShowcase: true,
    featuredOnHome: true,
  },
  {
    id: 'ai-workflow-document-portal',
    title: 'AI-Assisted Document & Workflow Portal',
    category: 'Web Apps',
    clientLabel: 'Sample Case Study · AI & Automation',
    summary:
      'An interactive web application integrating server-side AI summarization and structured document triage into a clean operational workspace.',
    challenge:
      'Sample brief: Help teams review incoming reports and extract structured summaries without manually copying text across tools.',
    solution:
      'Engineered a secure server-side API proxy with schema-validated AI outputs, responsive status views, and accessible keyboard controls.',
    deliverySummary:
      'Delivered secure API proxy routes, structured JSON pipelines, and responsive portal UI.',
    deliverables: [
      'Server-side AI integration & proxy endpoints',
      'Structured output cards & review workflow',
      'Accessible web application interface',
    ],
    stack: ['TypeScript', 'React', 'Node.js APIs', 'AI SDK'],
    imageUrl: '/src/assets/images/service_ai_applications_1796922370584.jpg',
    imageAlt: 'Workstation monitor showing an intelligent document analysis and workflow portal',
    testimonialSample: {
      quote:
        'Sample placeholder: "Integrating structured AI summaries directly into our review portal kept everything verifiable, fast, and easy for non-technical staff to use."',
      authorPlaceholder: 'Client Name (Editable Sample)',
      rolePlaceholder: 'Workflow Lead · Advisory Partner (Placeholder)',
      isEditablePlaceholder: true,
    },
    isSampleShowcase: true,
    featuredOnHome: true,
  },
];

export const ABOUT_VALUES: ValuePillar[] = [
  {
    index: '01',
    title: 'Direct Studio Collaboration',
    description:
      'Clients communicate directly with the builder responsible for design and code—eliminating handoff gaps and agency delays.',
  },
  {
    index: '02',
    title: 'Maintainable Architecture',
    description:
      'Every project is structured with clean TypeScript models, modular components, and clear API boundaries built for future expansion.',
  },
  {
    index: '03',
    title: 'Clarity Over Complexity',
    description:
      'We focus on readable interfaces, accessible controls, and practical business outcomes rather than unnecessary decorative clutter.',
  },
  {
    index: '04',
    title: 'A D Hub Studios Initiative',
    description:
      'Operating independently as a client-focused freelance studio aligned with D Hub Studios engineering standards.',
  },
];

export const SERVICE_WISE_PRICING: ServicePricingItem[] = SERVICES.map(
  (service) => ({
    serviceId: service.id,
    index: service.index,
    serviceTitle: service.title,
    category: service.category,
    shortSummary: service.shortSummary,
    scopeSummary: service.scopeNote,
    startingPriceInr: service.startingPriceInr,
    deliverables: service.deliverables,
  })
);

export const PACKAGE_TIERS_INR: PackageTier[] = [
  {
    id: 'starter-web',
    name: 'Foundation Website Package',
    audience: 'Small businesses & focused online launches',
    inrPricePlaceholder: '₹ [Pending Owner Approval]',
    internationalNote: 'Currency conversion pending owner configuration',
    summary:
      'Responsive multi-page website built to establish a clean digital presence and capture client enquiries.',
    features: [
      'Responsive Website Development & UI layout',
      'Technical SEO & OpenGraph metadata',
      'Validated client enquiry form',
      'Production deployment & handover notes',
    ],
    approvalStatus: 'Pricing & revision count pending owner approval',
  },
  {
    id: 'growth-platform',
    name: 'Business & E-Commerce Package',
    audience: 'Growing brands & online storefronts',
    inrPricePlaceholder: '₹ [Pending Owner Approval]',
    internationalNote: 'Currency conversion pending owner configuration',
    summary:
      'Tailored web platform or e-commerce storefront designed for catalog clarity, speed, and future API integration.',
    features: [
      'Custom UI/UX Design & reusable component system',
      'Product catalog, filtering & cart architecture',
      'Payment & enquiry workflow readiness',
      'WCAG AA accessibility & cross-device QA',
    ],
    approvalStatus: 'Pricing & scope details pending owner approval',
    recommended: true,
  },
  {
    id: 'custom-application',
    name: 'Full-Stack & Admin Console Package',
    audience: 'Custom web applications, portals & dashboards',
    inrPricePlaceholder: '₹ [Pending Owner Approval]',
    internationalNote: 'Currency conversion pending owner configuration',
    summary:
      'End-to-end web software covering Frontend, Backend, Database, API Integration, Admin Dashboards, and Deployment.',
    features: [
      'Full-stack architecture & database modeling',
      'Custom REST APIs & third-party integrations',
      'Role-aware Admin Dashboard & data tables',
      'Deployment setup & documentation handoff',
    ],
    approvalStatus: 'Scoped per project — pricing pending owner approval',
  },
];

export const HOW_IT_WORKS_STAGES: WorkflowStage[] = [
  {
    step: '01',
    title: 'Initial Enquiry & Discussion',
    summary:
      'You submit a project enquiry or reach out via the configured direct contact channel to outline your business goals and requirements.',
    activities: [
      'Review project objectives, target audience, and required features',
      'Clarify technical preferences and desired launch window',
      'Identify whether you need a website, e-commerce store, or full-stack app',
    ],
    clientOutput: 'Aligned project brief & initial scope understanding',
  },
  {
    step: '02',
    title: 'Scope Alignment & Kickoff Approval',
    summary:
      'We define deliverables, confirm pricing in INR (₹) or approved international currency, and agree on project milestones before starting.',
    activities: [
      'Finalize page/feature breakdown and technical architecture',
      'Confirm package or custom quote (pricing pending owner policy)',
      'Complete kickoff confirmation milestone',
    ],
    clientOutput: 'Confirmed project scope & kickoff milestone',
    requiresApprovalNote: 'Kickoff payment % pending owner approval',
  },
  {
    step: '03',
    title: 'Design & Development',
    summary:
      'We design interface layouts and build the frontend, backend, database, and API integrations in structured, testable increments.',
    activities: [
      'UI/UX structure, typography, and responsive component design',
      'Frontend engineering in React & TypeScript',
      'Backend APIs, database schema & third-party integrations where scoped',
    ],
    clientOutput: 'Interactive staging preview of core screens and workflows',
  },
  {
    step: '04',
    title: 'Client Review & Refinement',
    summary:
      'You test the staging build across desktop and mobile devices and share structured feedback before production release.',
    activities: [
      'Cross-device responsiveness and accessibility verification',
      'Content, copy, and visual polish adjustments',
      'Milestone review sign-off',
    ],
    clientOutput: 'Reviewed & approved staging release',
    requiresApprovalNote: 'Revision policy & mid-project milestone % pending approval',
  },
  {
    step: '05',
    title: 'Payment Milestone Completion',
    summary:
      'Payments follow transparent stage checkpoints tied to verified deliverables rather than unclear billing.',
    activities: [
      'Milestone verification prior to production release',
      'INR (₹) or approved international settlement method',
      'Invoice & confirmation record',
    ],
    clientOutput: 'Final milestone clearance',
    requiresApprovalNote: 'Exact payment rules & methods pending owner approval',
  },
  {
    step: '06',
    title: 'Final Delivery & Launch Support',
    summary:
      'We deploy the application to production, verify live behavior, and hand over clean documentation and source code.',
    activities: [
      'Production deployment, domain & HTTPS verification',
      'Source code repository & technical setup handoff',
      'Optional post-launch maintenance & support plan',
    ],
    clientOutput: 'Live production launch & handover package',
    requiresApprovalNote: 'Post-launch support duration & SLA pending owner approval',
  },
];

export const BUDGET_OPTIONS = [
  'To be discussed during consultation',
  'Starting from ₹999 – ₹2,500 INR (Focused Service Scope)',
  'Starting from ₹2,999 – ₹4,999 INR (Platform / Full-Stack / AI Scope)',
  'Custom Multi-Service Project Scope (INR ₹)',
  'International Currency Estimate (USD / EUR / GBP)',
];

export const TIMELINE_OPTIONS = [
  'Within 2–4 weeks',
  '1–2 months',
  '2–3 months',
  'Flexible / Exploring scope',
];
