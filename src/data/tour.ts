import type { PanelId } from '../lib/desk/panels';

/** What the tour says at one stop: the object it shows, named for the card, and a sentence or two about it. */
export interface TourCopy {
  /** The panel the stop's object opens. */
  readonly panel: PanelId;
  /** The object's name, the card's heading. */
  readonly name: string;
  /** One sentence, or two short ones. */
  readonly caption: string;
}

/**
 * The guided tour's stops, in the order the camera visits them (DESIGN.md §1).
 * {codeforces} is the best Codeforces rank, from the live numbers ("Codeforces
 * Expert"), filled in by fillCaption (src/lib/tour.ts) when the page is built.
 */
export const tourCopy: readonly TourCopy[] = [
  { panel: 'projects', name: 'Laptop', caption: 'Each window is a project. Open one to see how it was built.' },
  { panel: 'skills', name: 'Notebook', caption: 'Skills, each backed by the project that proves it.' },
  { panel: 'achievements', name: 'Trophy shelf', caption: 'JEE Advanced AIR 673, {codeforces}, and the hackathons.' },
  { panel: 'experience', name: 'Calendar', caption: 'What I’ve worked on, in the order it happened.' },
  { panel: 'about', name: 'Bat and ball', caption: 'Off the screen: cricket, handball, and questions people ask me.' },
];
