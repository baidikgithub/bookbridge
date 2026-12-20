import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Image,
  Modal,
  PanResponder,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Video from 'react-native-video';
import type { FeedAction, Post, PostAuthor } from '../constants/feed';
import { colors, space } from '../constants/theme';
import { useFeed } from '../state/feed';
import { StoryAvatar } from './Feed';
import { Icon } from './Icon';
import { useReduceMotion } from './Motion';

export type Story = { author: PostAuthor; posts: Post[] };

const PHOTO_MS = 5000;

// Full-screen stories, Instagram style: progress bars along the top, tap the right side for
// the next post and the left side for the previous one, hold to pause, swipe down to close.
// After someone's last post it moves on to the next person's story.
export function StoryViewer({
  stories,
  start,
  onClose,
  onAction,
  canRun,
}: {
  stories: Story[];
  start: number | null; // index into stories; null hides the viewer
  onClose: () => void;
  onAction: (a: FeedAction) => void;
  canRun: (a: FeedAction) => boolean;
}) {
  return (
    <Modal visible={start !== null} animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      {start !== null && stories[start] && (
        <StoryPlayer stories={stories} start={start} onClose={onClose} onAction={onAction} canRun={canRun} />
      )}
    </Modal>
  );
}

function StoryPlayer({
  stories,
  start,
  onClose,
  onAction,
  canRun,
}: {
  stories: Story[];
  start: number;
  onClose: () => void;
  onAction: (a: FeedAction) => void;
  canRun: (a: FeedAction) => boolean;
}) {
  const insets = useSafeAreaInsets();
  const feed = useFeed();
  const reduceMotion = useReduceMotion();
  // Open at the first post of this person's story that hasn't been seen yet.
  const [pos, setPos] = useState(() => {
    const posts = stories[start]!.posts;
    const unseen = posts.findIndex(p => !feed.isViewed(p.id));
    return { story: start, post: unseen === -1 ? 0 : unseen };
  });
  const [paused, setPaused] = useState(false);
  const [videoMs, setVideoMs] = useState<number | null>(null);
  const progress = useRef(new Animated.Value(0)).current;

  const story = stories[pos.story]!;
  const post = story.posts[pos.post]!;
  const isVideo = post.media.kind === 'video';

  const next = () => {
    if (pos.post + 1 < story.posts.length) {
      setPos({ story: pos.story, post: pos.post + 1 });
    } else if (pos.story + 1 < stories.length) {
      setPos({ story: pos.story + 1, post: 0 });
    } else {
      onClose();
    }
  };
  const prev = () => {
    if (pos.post > 0) {
      setPos({ story: pos.story, post: pos.post - 1 });
    } else if (pos.story > 0) {
      setPos({ story: pos.story - 1, post: 0 });
    } else {
      progress.setValue(0); // first post: start it again (a new pos object restarts the timer)
      setPos({ ...pos });
    }
  };

  // Each post shown counts as viewed; restart the progress bar.
  useEffect(() => {
    feed.markViewed(post.id);
    progress.setValue(0);
    setVideoMs(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [post.id]);

  // Photos and text run for a fixed time; videos for their own length once it's known.
  const duration = isVideo ? videoMs : PHOTO_MS;
  useEffect(() => {
    if (paused || duration === null) {
      return;
    }
    let done = false;
    progress.stopAnimation(value => {
      const anim = Animated.timing(progress, {
        toValue: 1,
        duration: Math.max(0, duration * (1 - value)),
        easing: Easing.linear,
        useNativeDriver: false,
      });
      anim.start(({ finished }) => finished && !done && next());
    });
    return () => {
      done = true;
      progress.stopAnimation();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pos, paused, duration]);

  // Swipe down to close.
  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_e, g) => g.dy > 12 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderRelease: (_e, g) => g.dy > 80 && onClose(),
    }),
  ).current;

  const button = post.button && canRun(post.button.action) ? post.button : undefined;
  const width = progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] });

  return (
    <View style={s.root} {...pan.panHandlers}>
      <StatusBar barStyle="light-content" />

      {/* Media */}
      <View style={s.media}>
        {post.media.kind === 'photo' ? (
          <Image source={post.media.source} style={s.fill} resizeMode="contain" accessibilityLabel={post.media.alt} />
        ) : post.media.kind === 'video' ? (
          <Video
            source={post.media.source}
            style={s.fill}
            resizeMode="contain"
            paused={paused}
            onLoad={e => setVideoMs(Math.max(1000, e.duration * 1000))}
            onEnd={next}
            onError={() => setVideoMs(PHOTO_MS)}
          />
        ) : (
          <View style={[s.textStory, { backgroundColor: post.media.background ?? '#F7F4EC' }]}>
            <Text
              style={[s.textStoryText, { color: post.media.ink ?? colors.ink }, !post.media.background && s.textStoryLong]}
              adjustsFontSizeToFit
              numberOfLines={20}
              minimumFontScale={0.6}
            >
              {post.caption}
            </Text>
          </View>
        )}
      </View>

      {/* Tap zones: left third goes back, the rest goes forward; hold anywhere to pause. */}
      <View style={s.zones}>
        <Pressable
          style={s.zoneBack}
          onPress={prev}
          onLongPress={() => setPaused(true)}
          onPressOut={() => setPaused(false)}
          accessibilityRole="button"
          accessibilityLabel="Previous"
        />
        <Pressable
          style={s.zoneNext}
          onPress={next}
          onLongPress={() => setPaused(true)}
          onPressOut={() => setPaused(false)}
          accessibilityRole="button"
          accessibilityLabel="Next"
        />
      </View>

      {/* Progress bars and header */}
      <View style={[s.top, { paddingTop: insets.top + space.sm }]} pointerEvents="box-none">
        <View style={s.bars}>
          {story.posts.map((p, i) => (
            <View key={p.id} style={s.bar}>
              {i < pos.post ? (
                <View style={[s.barFill, s.fill]} />
              ) : i === pos.post ? (
                <Animated.View style={[s.barFill, { width: reduceMotion && !isVideo ? '100%' : width }]} />
              ) : null}
            </View>
          ))}
        </View>
        <View style={s.head} pointerEvents="box-none">
          <StoryAvatar author={story.author} size={30} seen />
          <Text style={s.handle} numberOfLines={1}>
            {story.author.handle ?? story.author.name}
          </Text>
          <Text style={s.time} numberOfLines={1}>
            {post.sponsored ? 'Sponsored' : post.time}
          </Text>
          <View style={s.flex} />
          <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} hitSlop={12} style={s.close}>
            <Text style={s.closeText}>✕</Text>
          </Pressable>
        </View>
      </View>

      {/* Caption and call to action */}
      <View style={[s.bottom, { paddingBottom: insets.bottom + space.lg }]} pointerEvents="box-none">
        {post.media.kind !== 'text' && (
          <Text style={s.caption} numberOfLines={3}>
            {post.caption}
          </Text>
        )}
        {button && (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              onClose();
              onAction(button.action);
            }}
            style={({ pressed }) => [s.cta, pressed && s.pressed]}
          >
            <Text style={s.ctaText}>{button.label}</Text>
            <Icon name="chevronRight" size={18} color={colors.ink} strokeWidth={2} />
          </Pressable>
        )}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000000' },
  flex: { flex: 1 },
  fill: { width: '100%', height: '100%' },
  pressed: { opacity: 0.8 },
  media: { ...StyleSheet.absoluteFill, justifyContent: 'center' },
  textStory: { flex: 1, justifyContent: 'center', padding: space.xl + space.sm },
  textStoryText: { fontSize: 34, lineHeight: 42, fontWeight: '800', textAlign: 'center' },
  textStoryLong: { fontSize: 20, lineHeight: 29, fontWeight: '400', textAlign: 'left' },
  zones: { ...StyleSheet.absoluteFill, flexDirection: 'row' },
  zoneBack: { flex: 1 },
  zoneNext: { flex: 2 },
  top: { position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: space.sm, gap: space.sm },
  bars: { flexDirection: 'row', gap: 4 },
  bar: { flex: 1, height: 2.5, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.35)', overflow: 'hidden' },
  barFill: { height: '100%', backgroundColor: '#FFFFFF' },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.xs },
  handle: { color: '#FFFFFF', fontSize: 14, fontWeight: '600', maxWidth: '45%' },
  time: { color: 'rgba(255,255,255,0.7)', fontSize: 13 },
  close: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  closeText: { color: '#FFFFFF', fontSize: 22 },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: space.lg, gap: space.md },
  caption: { color: '#FFFFFF', fontSize: 15, lineHeight: 20, textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 6 },
  cta: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    paddingHorizontal: space.lg,
    minHeight: 44,
  },
  ctaText: { fontSize: 15, fontWeight: '600', color: colors.ink },
});
