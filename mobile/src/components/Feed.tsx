import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Image,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type HostInstance,
  type ImageSourcePropType,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Stop } from 'react-native-svg';
import Video from 'react-native-video';
import type { FeedAction, Post, PostAuthor, Promo } from '../constants/feed';
import type { Nav } from '../types';
import { colors, space } from '../constants/theme';
import { Icon } from './Icon';
import { useReduceMotion } from './Motion';
import { useFeed } from '../state/feed';

// --- Scroll signal ------------------------------------------------------------
// Videos play only while on screen. The Home ScrollView calls emit() as it scrolls and
// each video re-checks its own position, so scrolling doesn't re-render the whole screen.

type ScrollSignal = { emit: () => void; subscribe: (fn: () => void) => () => void };

export function createScrollSignal(): ScrollSignal {
  const listeners = new Set<() => void>();
  return {
    emit: () => listeners.forEach(fn => fn()),
    subscribe: fn => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

const ScrollSignalContext = createContext<ScrollSignal | null>(null);
export const ScrollSignalProvider = ScrollSignalContext.Provider;

// --- Promotions carousel ----------------------------------------------------------

const AUTO_ADVANCE_MS = 5000;

export function PromoCarousel({
  promos,
  onAction,
}: {
  promos: Promo[];
  onAction: (a: FeedAction) => void;
}) {
  const { width } = useWindowDimensions();
  const cardWidth = width - space.gutter * 2;
  const step = cardWidth + space.md;
  const scroller = useRef<ScrollViewInstance>(null);
  const [index, setIndex] = useState(0);
  const [dragging, setDragging] = useState(false);
  const reduceMotion = useReduceMotion();


  // Moves to the next banner every few seconds, unless the person is swiping or prefers less motion.
  useEffect(() => {
    if (dragging || reduceMotion || promos.length < 2) {
      return;
    }
    const timer = setTimeout(() => {
      const next = (index + 1) % promos.length;
      scroller.current?.scrollTo({ x: next * step, animated: true });
      setIndex(next);
    }, AUTO_ADVANCE_MS);
    return () => clearTimeout(timer);
  }, [index, dragging, reduceMotion, promos.length, step]);

  const onSettle = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    setIndex(Math.max(0, Math.min(promos.length - 1, Math.round(e.nativeEvent.contentOffset.x / step))));
    setDragging(false);
  };

  return (
    <View style={s.promoWrap}>
      <ScrollView
        ref={scroller}
        horizontal
        showsHorizontalScrollIndicator={false}
        style={s.bleed}
        contentContainerStyle={s.promoRow}
        decelerationRate="fast"
        snapToInterval={step}
        onScrollBeginDrag={() => setDragging(true)}
        onMomentumScrollEnd={onSettle}
      >
        {promos.map(p => (
          <Pressable
            key={p.id}
            accessibilityRole="button"
            accessibilityLabel={`${p.sponsor ? 'Sponsored. ' : ''}${p.title}. ${p.body}. ${p.cta}`}
            onPress={() => onAction(p.action)}
            style={({ pressed }) => [s.promo, { width: cardWidth, backgroundColor: p.background }, pressed && s.pressed]}
          >
            <View style={s.promoText}>
              <Text style={[s.promoKicker, { color: p.ink }]} numberOfLines={1}>
                {p.sponsor ? `Sponsored · ${p.sponsor}` : p.kicker}
              </Text>
              <Text style={[s.promoTitle, { color: p.ink }]} numberOfLines={2}>
                {p.title}
              </Text>
              <Text style={[s.promoBody, { color: p.ink }]} numberOfLines={1}>
                {p.body}
              </Text>
              <View style={[s.promoCta, { backgroundColor: p.ink }]}>
                <Text style={[s.promoCtaText, { color: p.background }]}>{p.cta}</Text>
              </View>
            </View>
            {p.image ? (
              <Image source={p.image} style={s.promoImage} resizeMode="cover" accessibilityIgnoresInvertColors />
            ) : (
              <View style={s.promoArt}>
                <Icon name="books" size={84} color={p.ink} strokeWidth={1.1} />
              </View>
            )}
          </Pressable>
        ))}
      </ScrollView>
      {promos.length > 1 && (
        <View style={s.dots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {promos.map((p, i) => (
            <View key={p.id} style={[s.dot, i === index && s.dotActive]} />
          ))}
        </View>
      )}
    </View>
  );
}

// --- Post card (Instagram layout) ---------------------------------------------------

const LIKE_RED = '#FF3040';
const DOUBLE_TAP_MS = 260;

// Instagram's post, top to bottom: header, edge-to-edge media, an optional call-to-action
// bar, the action row, likes, caption and time.
export function PostCard({
  post,
  onAction,
  canRun,
}: {
  post: Post;
  onAction: (a: FeedAction) => void;
  canRun: (a: FeedAction) => boolean;
}) {
  // Likes and saves are per user and kept on the server (see state/feed.tsx).
  const feed = useFeed();
  const liked = feed.isLiked(post.id);
  const saved = feed.isSaved(post.id);
  const likes = feed.likeCount(post);
  const [muted, setMuted] = useState(true);
  const { author, media } = post;
  const button = post.button && canRun(post.button.action) ? post.button : undefined;
  const reduceMotion = useReduceMotion();

  // Heart that pops over the media on double-tap, and the like button's little bounce.
  const burst = useRef(new Animated.Value(0)).current;
  const bounce = useRef(new Animated.Value(1)).current;
  const pulse = () => {
    if (reduceMotion) {
      return;
    }
    bounce.setValue(0.7);
    Animated.spring(bounce, { toValue: 1, friction: 3, tension: 180, useNativeDriver: true }).start();
  };
  const like = () => {
    feed.setLiked(post.id, true);
    pulse();
    if (reduceMotion) {
      return;
    }
    burst.setValue(0);
    Animated.sequence([
      Animated.spring(burst, { toValue: 1, friction: 4, tension: 120, useNativeDriver: true }),
      Animated.delay(350),
      Animated.timing(burst, { toValue: 2, duration: 220, useNativeDriver: true }),
    ]).start();
  };
  const toggleLike = () => {
    if (!liked) {
      pulse();
    }
    feed.setLiked(post.id, !liked);
  };

  // Double-tap the media to like (it never unlikes, as on Instagram). A single tap on a video
  // toggles its sound, after a short wait to rule out a double-tap.
  const lastTap = useRef(0);
  const singleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (singleTimer.current) {
      clearTimeout(singleTimer.current);
    }
  }, []);
  const onMediaPress = () => {
    const now = Date.now();
    if (now - lastTap.current < DOUBLE_TAP_MS) {
      lastTap.current = 0;
      if (singleTimer.current) {
        clearTimeout(singleTimer.current);
        singleTimer.current = null;
      }
      like();
      return;
    }
    lastTap.current = now;
    if (media.kind === 'video') {
      singleTimer.current = setTimeout(() => {
        singleTimer.current = null;
        setMuted(m => !m);
      }, DOUBLE_TAP_MS);
    }
  };

  const share = () => Share.share({ message: `${post.caption}\n\nShared from Book Bridge` }).catch(() => {});
  const openMenu = () =>
    Alert.alert(author.name, undefined, [
      { text: 'Share', onPress: share },
      ...(post.sponsored
        ? [{ text: 'Why you’re seeing this', onPress: () => Alert.alert('Sponsored', `${author.name} supports Book Bridge drives. Promotions are chosen by the Book Bridge team, not by your activity.`) }]
        : []),
      { text: 'Cancel', style: 'cancel' as const },
    ]);

  const mediaLabel =
    media.kind === 'text' ? post.caption : media.kind === 'video' ? `${media.alt}. Video, ${muted ? 'muted' : 'sound on'}` : media.alt;
  const burstStyle = {
    opacity: burst.interpolate({ inputRange: [0, 0.2, 1, 2], outputRange: [0, 1, 1, 0] }),
    transform: [{ scale: burst.interpolate({ inputRange: [0, 1, 2], outputRange: [0.2, 1, 1.15] }) }],
  };

  return (
    <View style={s.post}>
      {/* Header */}
      <View style={s.postHead}>
        <StoryAvatar author={author} size={34} />
        <View style={s.flex}>
          <Text style={s.username} numberOfLines={1}>
            {author.handle ?? author.name}
          </Text>
          {post.sponsored ? <Text style={s.subline}>Sponsored</Text> : author.subtitle ? <Text style={s.subline} numberOfLines={1}>{author.subtitle}</Text> : null}
        </View>
        {post.pinned && (
          <View accessibilityLabel="Pinned post">
            <Icon name="pin" size={18} />
          </View>
        )}
        <Pressable accessibilityRole="button" accessibilityLabel="More options" onPress={openMenu} hitSlop={10} style={s.headIcon}>
          <Icon name="more" size={22} strokeWidth={2.2} />
        </Pressable>
      </View>

      {/* Media, double-tap to like */}
      <Pressable
        onPress={onMediaPress}
        accessibilityRole={media.kind === 'video' ? 'button' : 'image'}
        accessibilityLabel={mediaLabel}
        accessibilityHint={media.kind === 'video' ? 'Tap for sound, double-tap to like' : 'Double-tap to like'}
        accessibilityActions={[{ name: 'like', label: 'Like' }]}
        onAccessibilityAction={e => e.nativeEvent.actionName === 'like' && like()}
      >
        {media.kind === 'video' ? (
          <FeedVideo source={media.source} aspect={media.aspect} muted={muted} />
        ) : media.kind === 'photo' ? (
          <FeedImage source={media.source} minRatio={post.sponsored ? 16 / 9 : undefined} />
        ) : media.background ? (
          // Short announcement as a square "text image", the way people post quotes on Instagram.
          <View style={[s.textSquare, { backgroundColor: media.background }]}>
            <Text style={[s.highlightText, { color: media.ink ?? colors.ink }]} adjustsFontSizeToFit numberOfLines={8} minimumFontScale={0.6}>
              {post.caption}
            </Text>
          </View>
        ) : (
          // Longer text as a 4:5 card, shrinking the type to fit.
          <View style={s.textPortrait}>
            <Text style={s.textPost} adjustsFontSizeToFit numberOfLines={18} minimumFontScale={0.65}>
              {post.caption}
            </Text>
          </View>
        )}
        <Animated.View style={[s.burst, burstStyle]} pointerEvents="none">
          <Icon name="heart" size={96} color={colors.surface} fill={colors.surface} strokeWidth={0} />
        </Animated.View>
      </Pressable>

      {/* Call to action, directly under the media like Instagram's "Learn more" bar */}
      {button && (
        <Pressable
          accessibilityRole="button"
          onPress={() => onAction(button.action)}
          style={({ pressed }) => [s.ctaBar, pressed && s.ctaBarPressed]}
        >
          <Text style={s.ctaText}>{button.label}</Text>
          <Icon name="chevronRight" size={18} color={colors.primary} strokeWidth={2} />
        </Pressable>
      )}

      {/* Actions */}
      <View style={s.actions}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={liked ? 'Unlike' : 'Like'}
          accessibilityState={{ selected: liked }}
          onPress={toggleLike}
          hitSlop={8}
          style={s.actionIcon}
        >
          <Animated.View style={{ transform: [{ scale: bounce }] }}>
            <Icon name="heart" size={26} color={liked ? LIKE_RED : colors.ink} fill={liked ? LIKE_RED : 'none'} strokeWidth={1.8} />
          </Animated.View>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Comment"
          onPress={() => Alert.alert('Comments', 'Comments are coming soon.')}
          hitSlop={8}
          style={s.actionIcon}
        >
          <Icon name="comment" size={25} strokeWidth={1.8} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Share" onPress={share} hitSlop={8} style={s.actionIcon}>
          <Icon name="share" size={24} strokeWidth={1.8} />
        </Pressable>
        <View style={s.flex} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={saved ? 'Remove from saved' : 'Save'}
          accessibilityState={{ selected: saved }}
          onPress={() => feed.setSaved(post.id, !saved)}
          hitSlop={8}
          style={s.actionIcon}
        >
          <Icon name="bookmark" size={25} color={colors.ink} fill={saved ? colors.ink : 'none'} strokeWidth={1.8} />
        </Pressable>
      </View>

      {/* Likes, caption, time */}
      <View style={s.meta}>
        <Text style={s.likeCount}>
          {likes.toLocaleString()} {likes === 1 ? 'like' : 'likes'}
        </Text>
        {media.kind !== 'text' && <Caption name={author.handle ?? author.name} text={post.caption} />}
        {post.time && <Text style={s.time}>{post.time}</Text>}
      </View>
    </View>
  );
}

// "username caption", two lines with "more" only when the caption is actually cut off.
function Caption({ name, text }: { name: string; text: string }) {
  const [expanded, setExpanded] = useState(false);
  const [clipped, setClipped] = useState(false);
  return (
    <Pressable
      disabled={!clipped || expanded}
      accessibilityRole={clipped && !expanded ? 'button' : 'text'}
      accessibilityHint={clipped && !expanded ? 'Shows the full caption' : undefined}
      onPress={() => setExpanded(true)}
    >
      <Text
        style={s.caption}
        numberOfLines={expanded ? undefined : 2}
        // Measure once at full length: more than 2 lines means "more" is needed.
        onTextLayout={e => !expanded && setClipped(e.nativeEvent.lines.length > 2)}
      >
        <Text style={s.captionName}>{name} </Text>
        {text}
      </Text>
      {clipped && !expanded && <Text style={s.more}>more</Text>}
    </Pressable>
  );
}

// Round avatar inside Instagram's gradient "story" ring; grey once the story has been seen.
export function StoryAvatar({ author, size = 56, seen }: { author: PostAuthor; size?: number; seen?: boolean }) {
  const ring = size + 8;
  const id = `ring-${author.initials}-${size}`;
  return (
    <View style={{ width: ring, height: ring }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={ring} height={ring} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id={id} x1="0" y1="1" x2="1" y2="0">
            <Stop offset="0" stopColor="#FEDA75" />
            <Stop offset="0.35" stopColor="#FA7E1E" />
            <Stop offset="0.65" stopColor="#D62976" />
            <Stop offset="1" stopColor="#962FBF" />
          </LinearGradient>
        </Defs>
        <Circle
          cx={ring / 2}
          cy={ring / 2}
          r={ring / 2 - (seen ? 0.75 : 1.25)}
          stroke={seen ? colors.border : `url(#${id})`}
          strokeWidth={seen ? 1.5 : 2.5}
          fill="none"
        />
      </Svg>
      <View
        style={[
          s.avatarInner,
          { width: size, height: size, borderRadius: size / 2, backgroundColor: author.color },
        ]}
      >
        <Text style={[s.avatarInitials, { color: author.ink, fontSize: size * 0.36 }]}>{author.initials}</Text>
      </View>
    </View>
  );
}

// --- Post image ----------------------------------------------------------------------

// Instagram's feed limits: portraits no taller than 4:5, landscapes no wider than 1.91:1.
const MIN_RATIO = 4 / 5;
const MAX_RATIO = 1.91;
const clampRatio = (r: number, min = MIN_RATIO) => Math.min(Math.max(r, min), MAX_RATIO);

// Width / height of an image: known straight away for bundled images, fetched for URLs.
function useImageRatio(source: ImageSourcePropType) {
  const bundled = Image.resolveAssetSource(source as any);
  const known = bundled?.width && bundled?.height ? bundled.width / bundled.height : undefined;
  const uri = !known && bundled?.uri ? bundled.uri : undefined;
  const [fetched, setFetched] = useState<number | undefined>();
  useEffect(() => {
    if (!uri) {
      return;
    }
    let alive = true;
    Image.getSize(uri, (w, h) => alive && h > 0 && setFetched(w / h), () => {});
    return () => {
      alive = false;
    };
  }, [uri]);
  return known ?? fetched ?? 1; // square until a remote image's size is known
}

// Full card width, height from the image's own shape clamped to 4:5 … 1.91:1, centre-cropped.
// The box has its final size from the start, with a placeholder, so the feed doesn't jump.
function FeedImage({ source, minRatio }: { source: ImageSourcePropType; minRatio?: number }) {
  const ratio = clampRatio(useImageRatio(source), minRatio);
  const [loaded, setLoaded] = useState(false);
  return (
    <View style={[s.media, { aspectRatio: ratio }]}>
      {!loaded && (
        <View style={s.imagePlaceholder} pointerEvents="none">
          <Icon name="photo" size={28} color={colors.faint} />
        </View>
      )}
      <Image
        source={source}
        style={StyleSheet.absoluteFill}
        resizeMode="cover"
        onLoadEnd={() => setLoaded(true)}
        accessibilityIgnoresInvertColors
      />
    </View>
  );
}

// --- Inline video ------------------------------------------------------------------

// Plays while at least 60% of it is on screen, like Instagram; the post handles taps.
function FeedVideo({ source, aspect, muted }: { source: number; aspect: number; muted: boolean }) {
  const signal = useContext(ScrollSignalContext);
  const box = useRef<HostInstance>(null);
  const { height: screenHeight } = useWindowDimensions();
  const [visible, setVisible] = useState(false);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const check = () =>
      box.current?.measureInWindow((_x, y, _w, h) => {
        if (!h) {
          return;
        }
        const shown = Math.min(y + h, screenHeight) - Math.max(y, 0);
        setVisible(shown / h >= 0.6);
      });
    check();
    return signal?.subscribe(check);
  }, [signal, screenHeight]);

  return (
    <View
      ref={box}
      onLayout={() => signal?.emit()}
      style={[s.media, s.videoBox, { aspectRatio: clampRatio(aspect) }]}
    >
      {failed ? (
        <View style={s.videoCenter}>
          <Text style={s.videoError}>Couldn’t play this video.</Text>
        </View>
      ) : (
        <Video
          source={source}
          style={StyleSheet.absoluteFill}
          resizeMode="cover"
          paused={!visible}
          muted={muted}
          repeat
          playInBackground={false}
          onReadyForDisplay={() => setReady(true)}
          onError={() => setFailed(true)}
        />
      )}
      {!ready && !failed && (
        <View style={s.videoCenter} pointerEvents="none">
          <ActivityIndicator color={colors.surface} />
        </View>
      )}
      {!failed && (
        <View style={s.muteBadge} pointerEvents="none">
          <Icon name={muted ? 'volumeOff' : 'volume'} size={14} color={colors.surface} strokeWidth={2} />
        </View>
      )}
    </View>
  );
}

// Runs a promotion's or post's action: open a tab or screen, or show details.
export function runFeedAction(nav: Pick<Nav, 'tab' | 'push'>, a: FeedAction) {
  if (a.type === 'tab') {
    nav.tab(a.tab);
  } else if (a.type === 'route') {
    nav.push(a.route);
  } else {
    Alert.alert(a.title, a.message);
  }
}

const s = StyleSheet.create({
  flex: { flex: 1 },
  pressed: { opacity: 0.85 },
  bleed: { marginHorizontal: -space.gutter },

  promoWrap: { gap: space.sm },
  promoRow: { gap: space.md, paddingHorizontal: space.gutter },
  promo: {
    height: 140,
    borderRadius: 22,
    overflow: 'hidden',
    flexDirection: 'row',
  },
  promoText: { flex: 1, padding: 14, paddingRight: space.sm, gap: 2, justifyContent: 'center' },
  promoKicker: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6, opacity: 0.75 },
  promoTitle: { fontSize: 18, lineHeight: 22, fontWeight: '800', letterSpacing: -0.3 },
  promoBody: { fontSize: 14, lineHeight: 18, opacity: 0.85 },
  promoCta: {
    alignSelf: 'flex-start',
    marginTop: 6,
    paddingHorizontal: space.md,
    paddingVertical: 5,
    borderRadius: 16,
  },
  promoCtaText: { fontSize: 14, fontWeight: '700' },
  promoImage: { width: '34%', height: '100%' },
  promoArt: { width: '34%', alignItems: 'center', justifyContent: 'center', opacity: 0.35 },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.border },
  dotActive: { width: 18, backgroundColor: colors.primary },

  // Posts run edge to edge on white, separated only by spacing, as on Instagram.
  post: { backgroundColor: colors.surface, paddingBottom: space.lg },
  postHead: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, paddingLeft: 12, paddingRight: 8 },
  headIcon: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  username: { fontSize: 14, fontWeight: '600', color: colors.ink },
  subline: { fontSize: 12, color: colors.ink, marginTop: 1 },
  avatarInner: { position: 'absolute', top: 4, left: 4, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: colors.surface },
  avatarInitials: { fontWeight: '700' },
  media: { width: '100%', backgroundColor: colors.field },
  imagePlaceholder: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  videoBox: { backgroundColor: colors.dark, overflow: 'hidden' },
  videoCenter: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  videoError: { color: colors.surface, fontSize: 15 },
  muteBadge: {
    position: 'absolute',
    right: space.md,
    bottom: space.md,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(38,38,38,0.8)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  burst: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  textSquare: { width: '100%', aspectRatio: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl + space.sm },
  highlightText: { fontSize: 30, lineHeight: 38, fontWeight: '800', textAlign: 'center', letterSpacing: -0.4 },
  textPortrait: { width: '100%', aspectRatio: 4 / 5, backgroundColor: '#F7F4EC', padding: space.xl, justifyContent: 'center' },
  textPost: { fontSize: 18, lineHeight: 26, color: colors.ink },
  ctaBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
    paddingHorizontal: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  ctaBarPressed: { backgroundColor: colors.primarySoft },
  ctaText: { fontSize: 14, fontWeight: '600', color: colors.primary },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 12, paddingTop: 6 },
  actionIcon: { minWidth: 32, minHeight: 36, alignItems: 'center', justifyContent: 'center' },
  meta: { paddingHorizontal: 12, gap: 4 },
  likeCount: { fontSize: 14, fontWeight: '600', color: colors.ink, fontVariant: ['tabular-nums'] },
  caption: { fontSize: 14, lineHeight: 18, color: colors.ink },
  captionName: { fontWeight: '600' },
  more: { fontSize: 14, color: colors.muted },
  time: { fontSize: 12, color: colors.muted, marginTop: 2 },
});
