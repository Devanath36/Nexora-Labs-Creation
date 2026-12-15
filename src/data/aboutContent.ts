export interface AboutApproachStep {
  step: string;
  title: string;
  description: string;
}

export interface EducationEntry {
  degree: string;
  detail: string;
}

export interface SkillGroup {
  category: string;
  items: string[];
}

export interface DeveloperProjectItem {
  id: string;
  index: string;
  title: string;
  focusArea: string;
  categories: string[];
  description: string;
  projectUrl?: string;
  repoUrl?: string;
}

export interface StudioAboutContent {
  heading: string;
  kicker: string;
  introduction: string[];
  vision: {
    title: string;
    description: string;
  };
  mission: {
    title: string;
    description: string;
  };
  beliefsHeading: string;
  beliefs: string[];
  approachHeading: string;
  approachSubtitle: string;
  approachSteps: AboutApproachStep[];
  technologyInterestsHeading: string;
  technologyInterests: string[];
  brandIdentity: {
    statement: string;
    initiative: string;
  };
  studioImage: {
    src: string;
    alt: string;
  };
}

export interface DeveloperProfileContent {
  sectionKicker: string;
  sectionHeading: string;
  name: string;
  role: string;
  initials: string;
  photo: {
    /** Set a valid image path or URL to replace the editable placeholder frame. */
    src: string;
    alt: string;
    placeholderLabel: string;
    placeholderHint: string;
  };
  introduction: string[];
  educationHeading: string;
  education: EducationEntry[];
  skillsHeading: string;
  skillsSubtitle: string;
  skillGroups: SkillGroup[];
  projectsHeading: string;
  projectsSubtitle: string;
  projects: DeveloperProjectItem[];
  connectHeading: string;
  socialLinks: {
    linkedinUrl: string;
    githubUrl: string;
    whatsappChannelUrl: string;
    /** Configure your live personal portfolio URL when ready. */
    portfolioUrl: string;
    portfolioPlaceholderNote: string;
  };
}

/**
 * Editable content configuration for Section 1 of the About page.
 */
export const STUDIO_ABOUT_CONTENT: StudioAboutContent = {
  kicker: 'About · A D Hub Studios Initiative',
  heading: 'About Nexora Labs Creation',
  introduction: [
    'Nexora Labs Creation is an emerging digital development studio focused on creating modern websites, web applications, and innovative digital solutions. We combine thoughtful design, reliable development practices, and technology to help transform ideas into functional digital experiences.',
    'Our goal is to make digital development accessible, practical, and valuable for individuals, startups, and businesses.',
  ],
  vision: {
    title: 'Our Vision',
    description:
      'To build meaningful digital experiences through creativity, technology, and continuous innovation.',
  },
  mission: {
    title: 'Our Mission',
    description:
      'To deliver user-friendly, responsive, and purpose-driven digital solutions that address real-world requirements and support business growth.',
  },
  beliefsHeading: 'What We Believe',
  beliefs: [
    'Design should be simple, attractive, and user-friendly.',
    'Every project should solve a meaningful problem.',
    'Quality and functionality matter as much as appearance.',
    'Technology should make everyday work easier.',
    'Clear communication is essential throughout development.',
  ],
  approachHeading: 'Our Approach',
  approachSubtitle:
    'A structured five-stage workflow designed for clarity from initial conversation to launch.',
  approachSteps: [
    {
      step: '01',
      title: 'Understand',
      description: "Learn about the client's idea and requirements.",
    },
    {
      step: '02',
      title: 'Plan',
      description: 'Define project scope, features, and development direction.',
    },
    {
      step: '03',
      title: 'Design',
      description: 'Create a clean and intuitive user experience.',
    },
    {
      step: '04',
      title: 'Develop',
      description: 'Build responsive and functional solutions.',
    },
    {
      step: '05',
      title: 'Deliver',
      description: 'Test the project and prepare it for deployment.',
    },
  ],
  technologyInterestsHeading: 'Our Technology Interests',
  technologyInterests: [
    'Website Development',
    'Full-Stack Development',
    'UI/UX Design',
    'E-Commerce',
    'Python',
    'AI-Powered Applications',
    'Backend Development',
    'Cloud Deployment',
  ],
  brandIdentity: {
    statement: 'Nexora Labs Creation – Design. Develop. Deliver.',
    initiative: 'A D Hub Studios Initiative.',
  },
  studioImage: {
    src: '/src/assets/images/about_studio_collaboration_1796919219351.jpg',
    alt: 'Nexora Labs Creation workspace for design and software development',
  },
};

/**
 * Editable personal profile configuration for Section 2 of the About page.
 */
export const DEVELOPER_PROFILE: DeveloperProfileContent = {
  sectionKicker: 'Personal Profile',
  sectionHeading: 'Meet the Developer',
  name: 'Devanath N',
  role: 'Computer Science Student | Aspiring Freelance Developer',
  initials: 'DN',
  photo: {
    /** Set a valid image path or URL to update the developer portrait. */
    src: '/assets/aistudio/devanath-portrait_0b51b10a.jpeg',
    alt: 'Devanath N — Developer portrait',
    placeholderLabel: 'Profile Photo Placeholder',
    placeholderHint: 'Editable portrait slot (configure src in aboutContent.ts)',
  },
  introduction: [
    "I'm Devanath N, a Computer Science student with an interest in web development, software development, and emerging technologies. I enjoy exploring new tools, building practical projects, and turning ideas into functional digital solutions.",
    "Through my learning journey and project development, I continue to improve my technical knowledge, problem-solving abilities, and development skills. I'm interested in working on creative digital projects and helping individuals and businesses establish their online presence.",
  ],
  educationHeading: 'Education',
  education: [
    {
      degree: 'B.Sc. Computer Science',
      detail: 'S.A. College of Arts and Science.',
    },
    {
      degree: 'MCA',
      detail: 'Pursuing.',
    },
  ],
  skillsHeading: 'Technical Skills & Tools',
  skillsSubtitle:
    'Core languages, tools, and active development areas explored through academic study and project builds.',
  skillGroups: [
    {
      category: 'Frontend',
      items: ['HTML', 'CSS'],
    },
    {
      category: 'Programming',
      items: ['Python'],
    },
    {
      category: 'Tools',
      items: ['Git', 'GitHub', 'VS Code', 'MS Excel'],
    },
    {
      category: 'Development Interests',
      items: [
        'React',
        'Full-Stack Development',
        'Backend Development',
        'AI Applications',
      ],
    },
  ],
  projectsHeading: 'Selected Projects',
  projectsSubtitle:
    'An editable showcase of personal and learning projects covering web applications, AI workflows, and admin interfaces.',
  projects: [
    {
      id: 'client-management-system',
      index: '01',
      title: 'Client Management System',
      focusArea: 'Web Application · Operations · React / Full-Stack',
      categories: ['React', 'Full-Stack'],
      description:
        'A structured web interface for organizing client records, tracking enquiries, and keeping project information accessible in one workspace.',
      projectUrl: '',
      repoUrl: '',
    },
    {
      id: 'edunova-mentormind-ai',
      index: '02',
      title: 'EduNova AI / MentorMind AI',
      focusArea: 'AI Application · Learning Support · Python / AI / React',
      categories: ['Python', 'AI', 'React'],
      description:
        'An AI-assisted study and mentoring concept built to help students organize topics, review concepts, and navigate guided learning workflows.',
      projectUrl: '',
      repoUrl: '',
    },
  ],
  connectHeading: 'Connect With Me',
  socialLinks: {
    linkedinUrl: 'https://www.linkedin.com/in/devanathn1706/',
    githubUrl: 'https://github.com/Devanath36',
    whatsappChannelUrl:
      'https://whatsapp.com/channel/0029Vb9XH5M35fLpgGlcsw1V',
    portfolioUrl: '',
    portfolioPlaceholderNote:
      'Personal Portfolio URL placeholder — configure socialLinks.portfolioUrl in src/data/aboutContent.ts when your portfolio site is live.',
  },
};
