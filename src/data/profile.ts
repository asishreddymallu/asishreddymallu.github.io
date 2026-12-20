/**
 * Who Asish is and how to reach him. The single source for the Quick view
 * and, later, the phone, the résumé tray and the hero on the desk.
 */

export interface ContactLink {
  id: 'email' | 'linkedin' | 'github' | 'codeforces';
  label: string;
  /** Shown next to the label, e.g. the address or handle. */
  value: string;
  href: string;
}

export interface Profile {
  name: string;
  role: string;
  location: string;
  /** Visual only (aria-hidden); screen readers get `heroSentence`. */
  heroWords: readonly string[];
  heroSentence: string;
  bio: string;
  resume: { href: string; label: string };
  contact: readonly ContactLink[];
}

export const profile: Profile = {
  name: 'Asish Reddy Mallu',
  role: 'B.Tech Computer Science, IIT Hyderabad, class of 2029',
  location: 'Hyderabad, IN',
  heroWords: ['builds software', 'solves problems', 'competes on Codeforces'],
  heroSentence: 'Asish Reddy Mallu builds software, solves problems and competes on Codeforces.',
  // Original bio, one em dash replaced (approved).
  bio:
    'I’m a developer, problem solver, and lifelong learner currently studying Computer Science at IIT Hyderabad. ' +
    'I build software, solve problems, and occasionally spend hours debugging a missing semicolon. ' +
    'Whether I’m exploring web development, tackling data structures & algorithms, or building projects from scratch, ' +
    'I’m driven by curiosity and a desire to improve every day. ' +
    'I believe great software comes from equal parts creativity, precision, and persistence, ' +
    'and I’m committed to turning ideas into reality.',
  resume: { href: 'asish_resume.pdf', label: 'Résumé (PDF)' },
  contact: [
    {
      id: 'email',
      label: 'Email',
      value: 'mallu.asishreddy@gmail.com',
      href: 'mailto:mallu.asishreddy@gmail.com',
    },
    {
      id: 'linkedin',
      label: 'LinkedIn',
      value: 'asishreddymallu',
      href: 'https://www.linkedin.com/in/asishreddymallu/',
    },
    {
      id: 'github',
      label: 'GitHub',
      value: 'asishreddymallu',
      href: 'https://github.com/asishreddymallu',
    },
    {
      id: 'codeforces',
      label: 'Codeforces',
      value: 'Asish_Uchiha',
      href: 'https://codeforces.com/profile/Asish_Uchiha',
    },
  ],
};
