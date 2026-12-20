import React, { useMemo, useRef, useState } from 'react';
import {
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { api } from '../api';
import {
  CategoryRail,
  Chip,
  FeaturedNovels,
  type LibraryMatches,
  createScrollSignal,
  Icon,
  PostCard,
  StoryAvatar,
  StoryViewer,
  type Story,
  PromoCarousel,
  runFeedAction,
  ScrollSignalProvider,
  StateView,
  type CategoryItem,
} from '../components';
import { POSTS, PROMOS, type FeedAction } from '../constants/feed';
import { NOVELS, recommendNovels, type Novel } from '../constants/novels';
import { colors, space } from '../constants/theme';
import { useAsync } from '../hooks';
import { useFeed } from '../state/feed';
import type { Book, Nav, User } from '../types';
import {
  canOpen,
  initials,
  tabsFor,
} from '../utils';

// Muted tints for the Services cards: a soft background with a deeper icon colour.
const TINTS = {
  green: { color: '#EAF4E2', ink: '#3B7D23' },
  sand: { color: '#F5EFE3', ink: '#8A6A2E' },
  sage: { color: '#E6EFEC', ink: '#3D6B5E' },
  stone: { color: '#ECEDF1', ink: '#4A5068' },
  rose: { color: '#F5EAEA', ink: '#8C4A4A' },
};

export function HomeScreen({
  nav,
  user,
  top,
}: {
  nav: Nav;
  user: User;
  top: number;
}) {
  const { data, error, loading, reload } = useAsync(
    () =>
      // Stats feed the Services counts; one donation is enough for the bell dot.
      Promise.all([api.stats(1), api.listDonations({ limit: 1 })]).then(
        ([stats, donations]) => ({ stats, donations: donations.data }),
      ),
    [],
  );
  // Featured: acclaimed novels, the ones matching the user's interests first, narrowed by the genre chip.
  const [genre, setGenre] = useState<string | undefined>();
  const recommended = useMemo(() => recommendNovels(user.interests), [user.interests]);
  const novels = genre ? recommended.filter(n => n.genre === genre) : recommended;
  // Which of them the library has a copy of.
  const library = useAsync(() => findInLibrary(NOVELS), []);
  const refresh = () => {
    reload();
    library.reload();
  };
  const openNovel = (novel: Novel) => {
    const book = library.data?.[novel.isbn];
    if (book) {
      nav.push({ name: 'Detail', bookId: book.id });
      return;
    }
    const where = book === null ? 'isn’t in the Book Bridge library yet.' : 'couldn’t be checked against the library just now.';
    Alert.alert(novel.title, `${novel.title} by ${novel.author} ${where}`, [
      ...(admin && book === null ? [{ text: 'Add to library', onPress: () => nav.push({ name: 'Review', isbn: novel.isbn }) }] : []),
      { text: 'OK', style: 'cancel' as const },
    ]);
  };

  const stats = data?.stats ?? null;
  const donations = data?.donations ?? [];
  const admin = user.role === 'admin';
  // Lets feed videos know the page scrolled, so they play only while on screen.
  const scrollSignal = useRef(createScrollSignal()).current;
  const onFeedAction = (a: FeedAction) => runFeedAction(nav, a);
  // Hide post buttons that lead somewhere this user can't go (e.g. Add for volunteers).
  const canRun = (a: FeedAction) =>
    a.type === 'tab'
      ? tabsFor(user).includes(a.tab)
      : a.type === 'route'
      ? canOpen(user, a.route.name)
      : true;
  const promos = PROMOS.filter(p => canRun(p.action));

  // Stories: one per author, with their posts in feed order. Unseen stories come first.
  const feed = useFeed();
  const [storyIndex, setStoryIndex] = useState<number | null>(null);
  const stories = useMemo(() => {
    const byAuthor = new Map<string, Story>();
    for (const post of POSTS) {
      const story = byAuthor.get(post.author.name) ?? { author: post.author, posts: [] };
      story.posts.push(post);
      byAuthor.set(post.author.name, story);
    }
    const all = [...byAuthor.values()];
    const seen = (st: Story) => st.posts.every(p => feed.isViewed(p.id));
    return [...all.filter(st => !seen(st)), ...all.filter(seen)];
    // Keep the order fixed while the viewer is open, so moving through stories doesn't reshuffle them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [feed.ready, storyIndex === null]);
  const firstName = user.name.split(/\s+/)[0] || user.name;

  const shortcuts: CategoryItem[] = [
    {
      key: 'explore',
      label: 'Explore Books',
      icon: 'books',
      ...TINTS.green,
      detail: stats ? `${stats.titles} titles` : undefined,
      onPress: () => nav.tab('Inventory'),
    },
    {
      key: 'donations',
      label: 'Donations',
      icon: 'gift',
      ...TINTS.sand,
      detail: stats ? `${stats.donated} given` : undefined,
      onPress: () => nav.push({ name: 'Donations' }),
    },
    {
      key: 'mybooks',
      label: 'My Books',
      icon: 'hand',
      ...TINTS.rose,
      detail: 'Pass books on',
      onPress: () => nav.push({ name: 'MyBooks' }),
    },
    {
      key: 'drives',
      label: 'Collection Drives',
      icon: 'box',
      ...TINTS.sage,
      onPress: () => nav.push({ name: 'Drives' }),
    },
    ...(admin
      ? [
          {
            key: 'history',
            label: 'Transfer History',
            icon: 'layers' as const,
            ...TINTS.sage,
            detail: 'All donations',
            onPress: () => nav.push({ name: 'History' }),
          },
          {
            key: 'reports',
            label: 'Reports',
            icon: 'chart' as const,
            ...TINTS.stone,
            onPress: () => nav.tab('Reports'),
          },
          {
            key: 'users',
            label: 'Users & Roles',
            icon: 'users' as const,
            ...TINTS.rose,
            onPress: () => nav.push({ name: 'Users' }),
          },
        ]
      : []),
  ];

  return (
    <ScrollSignalProvider value={scrollSignal}>
      <ScrollView
        style={s.root}
        contentContainerStyle={[s.content, { paddingTop: top }]}
        onScroll={scrollSignal.emit}
        scrollEventThrottle={100}
        refreshControl={
          <RefreshControl refreshing={loading && !!data} onRefresh={refresh} />
        }
      >
        <View style={s.body}>
          <View style={s.header}>
            <View style={s.greeting}>
              <Text style={s.welcome}>Welcome,</Text>
              <Text style={s.name} numberOfLines={1}>
                {firstName} 👋
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Recent activity"
              onPress={() => nav.push({ name: 'Donations' })}
              style={({ pressed }) => [s.circle, pressed && s.pressed]}
            >
              <Icon name="bell" size={22} />
              {donations.length > 0 && <View style={s.dot} />}
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Profile"
              onPress={() => nav.tab('Profile')}
              style={({ pressed }) => [s.avatar, pressed && s.pressed]}
            >
              <Text style={s.avatarText}>{initials(user.name) || '?'}</Text>
            </Pressable>
          </View>

          <PromoCarousel promos={promos} onAction={onFeedAction} />

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={s.bleed}
            contentContainerStyle={s.chips}
          >
            <Chip
              label="For you"
              selected={!genre}
              onPress={() => setGenre(undefined)}
            />
            {GENRES.map(g => (
              <Chip
                key={g}
                label={g}
                selected={genre === g}
                onPress={() => setGenre(genre === g ? undefined : g)}
              />
            ))}
          </ScrollView>

          <View style={s.featured}>
            <View style={s.featuredHead}>
              <View>
                <Text style={s.featuredTitle} accessibilityRole="header">Featured</Text>
                <Text style={s.featuredSub}>Novels we think you’ll love</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                onPress={() => nav.tab('Inventory')}
                hitSlop={8}
              >
                <Text style={s.seeAll}>See all</Text>
              </Pressable>
            </View>
            <FeaturedNovels
              key={genre ?? 'all'}
              novels={novels}
              library={library.data ?? {}}
              onOpen={openNovel}
            />
          </View>

          <CategoryRail title="Services" items={shortcuts} />

          {/* By subject, Recently added and Recent donations are on the Profile screen. */}
          {error && !stats && (
            <StateView error={error} onRetry={reload} />
          )}

          <View style={s.feed}>
            <View style={s.feedHeading}>
              <Text style={s.feedTitle} accessibilityRole="header">Community</Text>
              <Icon name="heart" size={24} />
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={s.stories}
              accessibilityLabel="Community stories"
            >
              {stories.map((story, i) => {
                const seen = story.posts.every(p => feed.isViewed(p.id));
                const name = story.author.handle ?? story.author.name;
                return (
                  <Pressable
                    key={story.author.name}
                    accessibilityRole="button"
                    accessibilityLabel={`${name}'s story${seen ? ', seen' : ''}`}
                    onPress={() => setStoryIndex(i)}
                    style={({ pressed }) => [s.story, pressed && s.pressed]}
                  >
                    <StoryAvatar author={story.author} size={58} seen={seen} />
                    <Text style={[s.storyName, seen && s.storyNameSeen]} numberOfLines={1}>
                      {name}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            {POSTS.map(p => (
              <PostCard
                key={p.id}
                post={p}
                onAction={onFeedAction}
                canRun={canRun}
              />
            ))}
          </View>
        </View>
      </ScrollView>
      <StoryViewer
        stories={stories}
        start={storyIndex}
        onClose={() => setStoryIndex(null)}
        onAction={onFeedAction}
        canRun={canRun}
      />
    </ScrollSignalProvider>
  );
}

const GENRES = [...new Set(NOVELS.map(n => n.genre))];

const normalise = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '');

// Looks each novel up in the library by title (the same ISBN or title counts as a match).
// A lookup that fails leaves the novel out, so it shows no badge rather than a wrong one.
function findInLibrary(novels: Novel[]): Promise<LibraryMatches> {
  return Promise.all(
    novels.map(n =>
      // "%" is a wildcard on the server, so curly and straight apostrophes both match.
      api
        .listBooks({ q: n.title.replace(/[’']/g, '%'), limit: 10 })
        .then(r => {
          const hit = r.data.find((b: Book) => b.isbn === n.isbn || normalise(b.title) === normalise(n.title));
          return [n.isbn, hit ?? null] as const;
        })
        .catch(() => null),
    ),
  ).then(pairs => Object.fromEntries(pairs.filter(p => p !== null)));
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { paddingBottom: space.xl },
  body: {
    paddingHorizontal: space.gutter,
    gap: space.xl,
    paddingTop: space.md,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  greeting: { flex: 1 },
  welcome: { fontSize: 15, color: colors.muted },
  name: {
    fontSize: 24,
    lineHeight: 30,
    fontWeight: '700',
    color: colors.ink,
    letterSpacing: -0.4,
  },
  circle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: {
    position: 'absolute',
    top: 12,
    right: 13,
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: colors.primary,
    borderWidth: 2,
    borderColor: colors.surface,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.primaryFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 16, fontWeight: '600', color: colors.onPrimary },
  pressed: { opacity: 0.8 },
  bleed: { marginHorizontal: -space.gutter },
  chips: { gap: space.sm, paddingHorizontal: space.gutter },
  featured: { gap: space.md },
  feed: { marginHorizontal: -space.gutter, backgroundColor: colors.surface, gap: 0 },
  feedHeading: { minHeight: 52, paddingHorizontal: space.gutter, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  feedTitle: { fontSize: 22, fontWeight: '700', color: colors.ink, letterSpacing: -0.3 },
  stories: { gap: space.md, paddingHorizontal: space.gutter, paddingTop: space.xs, paddingBottom: space.md },
  story: { width: 74, alignItems: 'center', gap: 4 },
  storyName: { maxWidth: 74, fontSize: 12, color: colors.ink },
  storyNameSeen: { color: colors.muted },
  featuredHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
  },
  featuredTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: colors.ink,
    letterSpacing: -0.3,
  },
  featuredSub: { fontSize: 14, color: colors.muted, marginTop: 2 },
  seeAll: { fontSize: 15, fontWeight: '600', color: colors.primary },
});
