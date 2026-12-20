// Acclaimed novels shown as recommendations in the Home screen's Featured section.
// Covers come from Open Library by ISBN; `keywords` match against a user's profile interests.

export type Novel = {
  isbn: string;
  title: string;
  author: string;
  year: number;
  genre: string;
  blurb: string;
  keywords: string[];
  paper: string; // page tint behind the cover, in the book's own palette
};

export const NOVELS: Novel[] = [
  {
    isbn: '9780062315007',
    title: 'The Alchemist',
    author: 'Paulo Coelho',
    year: 1988,
    genre: 'Inspirational',
    blurb: 'A shepherd boy crosses the desert in search of treasure and learns to listen to his heart along the way.',
    keywords: ['dreams', 'journey', 'philosophy', 'inspiration', 'spirituality'],
    paper: '#FBF3E4',
  },
  {
    isbn: '9780061120084',
    title: 'To Kill a Mockingbird',
    author: 'Harper Lee',
    year: 1960,
    genre: 'Classic',
    blurb: 'Scout Finch watches her father defend a Black man in a small Alabama town, and sees courage up close.',
    keywords: ['justice', 'classics', 'history', 'childhood', 'law'],
    paper: '#F4F1EA',
  },
  {
    isbn: '9780747532743',
    title: 'Harry Potter and the Philosopher’s Stone',
    author: 'J. K. Rowling',
    year: 1997,
    genre: 'Fantasy',
    blurb: 'An orphan learns on his eleventh birthday that he is a wizard, and a new school changes everything.',
    keywords: ['fantasy', 'magic', 'adventure', 'school', 'children'],
    paper: '#F1F0FA',
  },
  {
    isbn: '9780141439518',
    title: 'Pride and Prejudice',
    author: 'Jane Austen',
    year: 1813,
    genre: 'Romance',
    blurb: 'Elizabeth Bennet and Mr Darcy misjudge each other badly before they learn to see clearly.',
    keywords: ['romance', 'classics', 'love', 'society', 'literature'],
    paper: '#F6EEEE',
  },
  {
    isbn: '9780451524935',
    title: '1984',
    author: 'George Orwell',
    year: 1949,
    genre: 'Dystopian',
    blurb: 'In a state that watches every move, one man dares to keep a private thought, and a diary.',
    keywords: ['politics', 'dystopia', 'freedom', 'classics', 'society'],
    paper: '#EFF1F3',
  },
  {
    isbn: '9780375842207',
    title: 'The Book Thief',
    author: 'Markus Zusak',
    year: 2005,
    genre: 'Historical',
    blurb: 'In wartime Germany, a girl steals books and shares them with the people hiding in her basement.',
    keywords: ['history', 'war', 'reading', 'books', 'friendship'],
    paper: '#F3EFE8',
  },
  {
    isbn: '9780812979657',
    title: 'The God of Small Things',
    author: 'Arundhati Roy',
    year: 1997,
    genre: 'Literary',
    blurb: 'Twins in Kerala live through one summer that quietly reshapes their family forever.',
    keywords: ['india', 'family', 'literature', 'kerala', 'booker'],
    paper: '#EEF4EC',
  },
  {
    isbn: '9781594631931',
    title: 'The Kite Runner',
    author: 'Khaled Hosseini',
    year: 2003,
    genre: 'Literary',
    blurb: 'A friendship in Kabul is broken by one act of cowardice, and years later there is a way to be good again.',
    keywords: ['friendship', 'afghanistan', 'family', 'redemption', 'literature'],
    paper: '#F5F0E6',
  },
  {
    isbn: '9780743273565',
    title: 'The Great Gatsby',
    author: 'F. Scott Fitzgerald',
    year: 1925,
    genre: 'Classic',
    blurb: 'A mysterious millionaire throws dazzling parties on Long Island, all for one woman across the bay.',
    keywords: ['classics', 'love', 'wealth', 'america', 'literature'],
    paper: '#EEF2F6',
  },
  {
    isbn: '9780064400558',
    title: 'Charlotte’s Web',
    author: 'E. B. White',
    year: 1952,
    genre: 'Children’s',
    blurb: 'A clever spider spins words into her web to save her friend, a pig named Wilbur.',
    keywords: ['children', 'friendship', 'animals', 'reading', 'kids'],
    paper: '#F2F6EC',
  },
];

export const novelCover = (isbn: string) => `https://covers.openlibrary.org/b/isbn/${isbn}-L.jpg?default=false`;

// Novels that match the user's interests come first; the rest keep the list's order.
export function recommendNovels(interests: string[] = []): Novel[] {
  const wanted = interests.map(i => i.trim().toLowerCase()).filter(Boolean);
  if (!wanted.length) {
    return NOVELS;
  }
  const score = (n: Novel) => {
    const words = [n.genre.toLowerCase(), ...n.keywords];
    return wanted.filter(w => words.some(k => k.includes(w) || w.includes(k))).length;
  };
  return NOVELS.map((n, i) => ({ n, i, s: score(n) }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map(x => x.n);
}
