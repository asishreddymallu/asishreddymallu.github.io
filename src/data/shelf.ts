import { tourCopy, type TourCopy } from './tour';

/**
 * What the phone's shelf says about each object (DESIGN.md §6), in tour
 * order: the tour's own words for the five it visits, then the résumé and the phone.
 */
export const shelfCopy: readonly TourCopy[] = [
  ...tourCopy,
  {
    panel: 'resume',
    name: 'Printed résumé',
    caption: 'One page: education, projects and results, to read here or download.',
  },
  { panel: 'contact', name: 'Phone', caption: 'Email, LinkedIn, GitHub and Codeforces, all in one place.' },
];
