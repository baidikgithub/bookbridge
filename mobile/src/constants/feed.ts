import type { ImageSourcePropType } from 'react-native';
import type { Route, Tab } from '../types';

// Home screen promotions and posts. This is fixed sample content shipped with the app:
// edit this file to change it (a new build is needed). "Sunrise Stationers" is a made-up
// sponsor used to show how an in-house sponsored card looks; replace it with a real partner
// or remove it before release.
//
// Media in src/assets/feed:
//   app-tour.mp4             first 20 s of the project's own demo video (images/), re-encoded
//   book-week-poster.jpg     "Swing into books", Book Week 1964, Bruno Munari: public domain (Wikimedia Commons)
//   childrens-library.jpg    Children's library at the Broomfield Library, HonjuTheCat: CC0 (Wikimedia Commons)
//   girl-reading.jpg         "A girl is reading a book for school", Xzpq: CC0 (Wikimedia Commons)
//   girls-reading.jpg        "Two young girls reading book", Library of Congress: public domain (Wikimedia Commons)

// What tapping a promotion or a post's button does.
export type FeedAction =
  | { type: 'tab'; tab: Tab }
  | { type: 'route'; route: Route }
  | { type: 'info'; title: string; message: string };

export type Promo = {
  id: string;
  kicker: string; // small line above the title, e.g. "Collection drive"
  title: string;
  body: string;
  cta: string;
  action: FeedAction;
  background: string;
  ink: string;
  image?: ImageSourcePropType;
  sponsor?: string; // set for paid/partner promotions; shows a "Sponsored" label
};

export type PostAuthor = {
  name: string;
  handle?: string; // shown as the username, Instagram style; falls back to name
  subtitle?: string; // second line in the post header, e.g. a place
  initials: string;
  color: string;
  ink: string;
};

export type Post = {
  id: string;
  author: PostAuthor;
  time?: string; // shown under the caption as-is, e.g. "2 days ago"; sponsored posts have none
  pinned?: boolean; // shows a pin in the header, like a pinned Instagram post
  caption: string;
  likes: number;
  // For text posts the caption is the post. Give a background for a short announcement in
  // large type on a square coloured card; leave it out for a longer note on a 4:5 card.
  media: // Shown full width, with its height from the image's own shape, kept between 4:5 (portrait)
  // and 1.91:1 (landscape) and centre-cropped, like Instagram's feed.
  | { kind: 'photo'; source: ImageSourcePropType; alt: string }
    | { kind: 'video'; source: number; aspect: number; alt: string }
    | { kind: 'text'; background?: string; ink?: string };
  button?: { label: string; action: FeedAction };
  sponsored?: boolean;
};

const TEAM: PostAuthor = {
  name: 'Book Bridge',
  handle: 'bookbridge',
  subtitle: 'Book donation drives',
  initials: 'BB',
  color: '#A6E57E',
  ink: '#16330B',
};
const VOLUNTEERS: PostAuthor = {
  name: 'Volunteer Stories',
  handle: 'volunteer.stories',
  initials: 'VS',
  color: '#F5EFE3',
  ink: '#8A6A2E',
};
const SPONSOR: PostAuthor = {
  name: 'Sunrise Stationers',
  handle: 'sunrise.stationers',
  initials: 'SS',
  color: '#ECEDF1',
  ink: '#4A5068',
};

const SPONSOR_INFO: FeedAction = {
  type: 'info',
  title: 'Sunrise Stationers',
  message:
    'For every 5 books donated through a Book Bridge drive, Sunrise Stationers gives a notebook set to a child at the receiving school.\n\nSample promotion: replace with a real partner before release.',
};

export const PROMOS: Promo[] = [
  {
    id: 'winter-drive',
    kicker: 'Collection drive',
    title: 'Winter Book Drive',
    body: 'Help us collect 500 school books by 31 January.',
    cta: 'See drives',
    action: { type: 'route', route: { name: 'Drives' } },
    background: '#A6E57E',
    ink: '#16330B',
    image: require('../assets/feed/childrens-library.jpg'),
  },
  {
    id: 'scan-tip',
    kicker: 'New',
    title: 'Scan a barcode, skip the typing',
    body: 'Title, author and cover fill in from the ISBN.',
    cta: 'Add a book',
    action: { type: 'tab', tab: 'Add' },
    background: '#E6EFEC',
    ink: '#24473D',
  },
  {
    id: 'sponsor-notebooks',
    kicker: 'Partner offer',
    title: 'A notebook for every 5 books',
    body: 'Sunrise Stationers matches your donations.',
    cta: 'Learn more',
    action: SPONSOR_INFO,
    background: '#F5EFE3',
    ink: '#5C4418',
    image: require('../assets/feed/book-week-poster.jpg'),
    sponsor: 'Sunrise Stationers',
  },
];

export const POSTS: Post[] = [
  {
    id: 'app-tour',
    author: TEAM,
    time: '2 days ago',
    pinned: true,
    caption:
      'New here? Take a 20-second tour of Book Bridge: browse the catalogue, filter by subject and grade, and see where every donated book ends up.',
    likes: 48,
    media: {
      kind: 'video',
      source: require('../assets/feed/app-tour.mp4'),
      aspect: 9 / 16,
      alt: 'Screen recording of the Book Bridge app',
    },
    button: {
      label: 'Explore books',
      action: { type: 'tab', tab: 'Inventory' },
    },
  },
  {
    id: 'second-chapter',
    author: TEAM,
    time: '20 hours ago',
    caption: 'Every book deserves a second chapter. Pass yours on. 📚',
    likes: 212,
    media: { kind: 'text', background: '#A6E57E', ink: '#16330B' },
  },
  {
    id: 'book-week',
    author: TEAM,
    time: '1 day ago',
    caption:
      'Book Week is coming up. Bring a book you loved as a child to any drive this week, and we’ll make sure it finds a new reader.',
    likes: 126,
    media: {
      kind: 'photo',
      source: require('../assets/feed/book-week-poster.jpg'),
      alt: 'Vintage poster: Swing into books, Book Week',
    },
    button: {
      label: 'Find a drive',
      action: { type: 'route', route: { name: 'Drives' } },
    },
  },
  {
    id: 'reader-story',
    author: VOLUNTEERS,
    time: '3 days ago',
    caption:
      '“I passed on my old storybooks last month. Seeing them on a classroom shelf made my week.” Every book you pass on through My Books is tracked, so you can see where it goes.',
    likes: 87,
    media: {
      kind: 'photo',
      source: require('../assets/feed/girl-reading.jpg'),
      alt: 'A girl reading a storybook',
    },
    button: {
      label: 'Pass a book on',
      action: { type: 'route', route: { name: 'MyBooks' } },
    },
  },
  {
    id: 'condition-tips',
    author: TEAM,
    time: '4 days ago',
    caption:
      'Quick guide to grading a donated book:\n\n• Excellent: looks new, no writing or loose pages.\n• Good: some wear on the cover, a little pencil inside.\n• Fair: well used but every page is there and readable.\n• Poor: heavy wear or a loose cover, but still complete.\n\nIf pages are missing or water-damaged, please set the book aside for recycling instead of adding it. Accurate grades help schools know what they’re getting, and keep children from receiving books they can’t use.',
    likes: 41,
    media: { kind: 'text' },
  },
  {
    id: 'sponsor-library',
    author: SPONSOR,
    sponsored: true,
    caption:
      'Every 5 books you donate through Book Bridge, we add a notebook set for a child at the receiving school.',
    likes: 34,
    media: {
      kind: 'photo',
      source: require('../assets/feed/childrens-library.jpg'),
      alt: 'A bright children’s library with bookshelves',
    },
    button: { label: 'Learn more', action: SPONSOR_INFO },
  },
  {
    id: 'storytime',
    author: TEAM,
    time: '1 week ago',
    caption:
      'Picture books are our most requested books for grades 1–3. If you have some at home, add them to the inventory and we’ll match them to a school.',
    likes: 64,
    media: {
      kind: 'photo',
      source: require('../assets/feed/girls-reading.jpg'),
      alt: 'Classic illustration of two young girls reading a book together',
    },
    button: { label: 'Add a book', action: { type: 'tab', tab: 'Add' } },
  },
];
