import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Image, PanResponder, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, space } from '../constants/theme';
import { novelCover, type Novel } from '../constants/novels';
import type { Book } from '../types';
import { useReduceMotion } from './Motion';

// isbn -> the library's copy, null when the library doesn't have it, missing while still checking.
export type LibraryMatches = Record<string, Book | null>;

const PAGE_HEIGHT = 262;
const TURN_MS = 750;
const DWELL_MS = 5500; // how long each page stays before turning on its own
const SERIF = Platform.select({ ios: 'Georgia', default: 'serif' });

type Turn = { from: number; to: number; dir: 1 | -1 };

// Recommended novels shown as pages of a book: every few seconds the page lifts at its right
// edge and turns over on the spine to reveal the next novel. Swipe left or right to turn pages.
export function FeaturedNovels({
  novels,
  library,
  onOpen,
}: {
  novels: Novel[];
  library: LibraryMatches;
  onOpen: (novel: Novel) => void;
}) {
  const reduce = useReduceMotion();
  const [index, setIndex] = useState(0);
  const [turn, setTurn] = useState<Turn | null>(null);
  const [held, setHeld] = useState(false); // finger on the page: don't turn under it
  const progress = useRef(new Animated.Value(0)).current; // 0 = flat, 1 = turned away
  const count = novels.length;

  const go = useCallback(
    (dir: 1 | -1) => {
      if (turn || count < 2) {
        return;
      }
      const to = (index + dir + count) % count;
      if (reduce) {
        setIndex(to);
        return;
      }
      // Forward: the current page turns away (0 -> 1). Back: the previous page turns back in (1 -> 0).
      progress.setValue(dir === 1 ? 0 : 1);
      setTurn({ from: index, to, dir });
      Animated.timing(progress, {
        toValue: dir === 1 ? 1 : 0,
        duration: TURN_MS,
        easing: Easing.inOut(Easing.cubic),
        useNativeDriver: true,
      }).start(() => {
        setIndex(to);
        setTurn(null);
      });
    },
    [turn, count, index, reduce, progress],
  );

  // Turn on a timer. Off with Reduce Motion, so the content never changes on its own.
  useEffect(() => {
    if (reduce || held || turn || count < 2) {
      return;
    }
    const t = setTimeout(() => go(1), DWELL_MS);
    return () => clearTimeout(t);
  }, [reduce, held, turn, count, go, index]);

  const goRef = useRef(go);
  goRef.current = go;
  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
      onPanResponderGrant: () => setHeld(true),
      onPanResponderRelease: (_, g) => {
        setHeld(false);
        if (g.dx < -40) {
          goRef.current(1);
        } else if (g.dx > 40) {
          goRef.current(-1);
        }
      },
      onPanResponderTerminate: () => setHeld(false),
    }),
  ).current;

  if (!count) {
    return null;
  }

  const under = turn ? (turn.dir === 1 ? turn.to : turn.from) : index;
  const top = turn ? (turn.dir === 1 ? turn.from : turn.to) : null;
  const shown = turn ? turn.to : index;

  // The turning page pivots on its left edge (the spine) and lifts toward the reader.
  const rotate = progress.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-92deg'] });
  const turningShade = progress.interpolate({ inputRange: [0, 1], outputRange: [0, 0.45] });
  const revealShade = progress.interpolate({ inputRange: [0, 1], outputRange: [0.28, 0] });

  return (
    <View>
      <View
        {...pan.panHandlers}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={`Recommended novel ${shown + 1} of ${count}: ${novels[shown]!.title} by ${novels[shown]!.author}`}
        accessibilityHint="Swipe up or down to turn the page. Double-tap to open."
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }, { name: 'activate' }]}
        onAccessibilityAction={e =>
          e.nativeEvent.actionName === 'increment'
            ? go(1)
            : e.nativeEvent.actionName === 'decrement'
            ? go(-1)
            : onOpen(novels[shown]!)
        }
        style={s.book}
      >
        <Page novel={novels[under]!} number={under + 1} count={count} match={library[novels[under]!.isbn]} onPress={() => onOpen(novels[under]!)} onHold={setHeld}>
          {turn && <Animated.View pointerEvents="none" style={[s.shade, { opacity: revealShade }]} />}
        </Page>

        {top !== null && (
          <Animated.View
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, s.turning, { transform: [{ perspective: 1400 }, { rotateY: rotate }] }]}
          >
            <Page novel={novels[top]!} number={top + 1} count={count} match={library[novels[top]!.isbn]}>
              <Animated.View style={[s.shade, { opacity: turningShade }]} />
            </Page>
          </Animated.View>
        )}
      </View>

      <View style={s.dots} importantForAccessibility="no-hide-descendants">
        {novels.map((n, i) => (
          <View key={n.isbn} style={[s.dot, i === shown && s.dotOn]} />
        ))}
      </View>
    </View>
  );
}

function Page({
  novel,
  number,
  count,
  match,
  onPress,
  onHold,
  children,
}: {
  novel: Novel;
  number: number;
  count: number;
  match: Book | null | undefined;
  onPress?: () => void;
  onHold?: (on: boolean) => void;
  children?: React.ReactNode;
}) {
  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => onHold?.(true)}
      onPressOut={() => onHold?.(false)}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[s.page, { backgroundColor: novel.paper }]}
    >
      <View style={s.spine} />
      <View style={s.spineSoft} />

      <View style={s.body}>
        <CoverImage novel={novel} />
        <View style={s.info}>
          <Text style={s.genre}>{novel.genre.toUpperCase()}</Text>
          <Text style={s.title} numberOfLines={3}>
            {novel.title}
          </Text>
          <Text style={s.author} numberOfLines={1}>
            {novel.author} · {novel.year}
          </Text>
          <Text style={s.blurb} numberOfLines={4}>
            {novel.blurb}
          </Text>
        </View>
      </View>

      <View style={s.footer}>
        <Availability match={match} />
        <Text style={s.folio}>
          {number} / {count}
        </Text>
      </View>
      {children}
    </Pressable>
  );
}

function Availability({ match }: { match: Book | null | undefined }) {
  if (match === undefined) {
    return <View />;
  }
  if (match === null) {
    return <Text style={[s.badge, s.badgeOff]}>Not in the library yet</Text>;
  }
  const left = match.available_quantity;
  return (
    <Text style={[s.badge, left > 0 ? s.badgeOn : s.badgeOff]}>
      {left > 0 ? `In the library · ${left} available` : 'In the library · all given out'}
    </Text>
  );
}

function CoverImage({ novel }: { novel: Novel }) {
  const [failed, setFailed] = useState(false);
  return (
    <View style={s.cover}>
      {failed ? (
        <View style={s.coverFallback}>
          <Text style={s.coverFallbackTitle} numberOfLines={4}>
            {novel.title}
          </Text>
          <Text style={s.coverFallbackAuthor} numberOfLines={2}>
            {novel.author}
          </Text>
        </View>
      ) : (
        <Image
          source={{ uri: novelCover(novel.isbn) }}
          style={s.coverImage}
          resizeMode="cover"
          onError={() => setFailed(true)}
          accessibilityIgnoresInvertColors
        />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  book: { height: PAGE_HEIGHT },
  page: {
    height: PAGE_HEIGHT,
    borderRadius: 6,
    borderTopRightRadius: 18,
    borderBottomRightRadius: 18,
    overflow: 'hidden',
    paddingLeft: space.xl,
    paddingRight: space.lg,
    paddingVertical: space.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#00000014',
  },
  turning: { transformOrigin: 'left center', shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 12, shadowOffset: { width: 6, height: 4 }, elevation: 6 },
  // A darker strip and a softer one beside it read as the fold of the spine.
  spine: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 6, backgroundColor: '#00000024' },
  spineSoft: { position: 'absolute', left: 6, top: 0, bottom: 0, width: 10, backgroundColor: '#0000000A' },
  shade: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: '#000' },
  body: { flex: 1, flexDirection: 'row', gap: space.lg },
  cover: {
    width: 112,
    height: 168,
    borderRadius: 4,
    backgroundColor: '#E3DED2',
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 8,
    shadowOffset: { width: 2, height: 5 },
    elevation: 5,
  },
  coverImage: { width: '100%', height: '100%', borderRadius: 4 },
  coverFallback: { flex: 1, borderRadius: 4, padding: space.sm, justifyContent: 'center', backgroundColor: colors.primaryInk, gap: 6 },
  coverFallbackTitle: { fontFamily: SERIF, fontSize: 15, lineHeight: 19, fontWeight: '700', color: '#FFFFFF' },
  coverFallbackAuthor: { fontSize: 11, color: '#FFFFFFCC' },
  info: { flex: 1, gap: 4 },
  genre: { fontSize: 11, fontWeight: '700', letterSpacing: 1.2, color: colors.primary },
  title: { fontFamily: SERIF, fontSize: 21, lineHeight: 25, fontWeight: '700', color: colors.ink },
  author: { fontSize: 13, color: colors.muted },
  blurb: { marginTop: 4, fontFamily: SERIF, fontSize: 14, lineHeight: 19, color: colors.inkSoft },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: space.md },
  badge: { overflow: 'hidden', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4, fontSize: 12, fontWeight: '600' },
  badgeOn: { backgroundColor: colors.okBg, color: colors.okInk },
  badgeOff: { backgroundColor: '#0000000D', color: colors.muted },
  folio: { fontFamily: SERIF, fontSize: 13, fontStyle: 'italic', color: colors.muted },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: space.md },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.line },
  dotOn: { width: 18, backgroundColor: colors.primary },
});
