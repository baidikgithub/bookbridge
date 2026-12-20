import React, { useState } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, PostCard, runFeedAction } from '../components';
import type { FeedAction, Post } from '../constants/feed';
import { colors, radius, space } from '../constants/theme';
import { useFeed } from '../state/feed';
import type { Nav, User } from '../types';
import { canOpen, tabsFor } from '../utils';

type Tab = 'saved' | 'liked';

// The posts this user saved or liked on the Home feed, as an Instagram-style grid.
export function ProfilePosts({ nav, user }: { nav: Nav; user: User }) {
  const feed = useFeed();
  const [tab, setTab] = useState<Tab>('saved');
  const [open, setOpen] = useState<Post | null>(null);
  const [gridWidth, setGridWidth] = useState(0);
  const size = gridWidth ? (gridWidth - GAP * 2) / 3 : 0; // three squares per row
  const posts = tab === 'saved' ? feed.savedPosts : feed.likedPosts;

  const canRun = (a: FeedAction) =>
    a.type === 'tab' ? tabsFor(user).includes(a.tab) : a.type === 'route' ? canOpen(user, a.route.name) : true;
  const onAction = (a: FeedAction) => {
    setOpen(null);
    runFeedAction(nav, a);
  };

  return (
    <View style={s.wrap}>
      <View style={s.tabs} accessibilityRole="tablist">
        <TabButton icon="bookmark" label={`Saved (${feed.savedPosts.length})`} on={tab === 'saved'} onPress={() => setTab('saved')} />
        <TabButton icon="heart" label={`Liked (${feed.likedPosts.length})`} on={tab === 'liked'} onPress={() => setTab('liked')} />
      </View>

      {posts.length === 0 ? (
        <View style={s.empty}>
          <Icon name={tab === 'saved' ? 'bookmark' : 'heart'} size={30} color={colors.muted} />
          <Text style={s.emptyTitle}>{tab === 'saved' ? 'No saved posts yet' : 'No liked posts yet'}</Text>
          <Text style={s.emptyText}>
            {tab === 'saved'
              ? 'Tap the bookmark on a Community post to keep it here.'
              : 'Tap the heart (or double-tap a photo) on a Community post.'}
          </Text>
        </View>
      ) : (
        <View style={s.grid} onLayout={e => setGridWidth(e.nativeEvent.layout.width)}>
          {size > 0 && posts.map(p => <Thumb key={p.id} post={p} size={size} onPress={() => setOpen(p)} />)}
        </View>
      )}

      <PostModal post={open} title={tab === 'saved' ? 'Saved' : 'Liked'} onClose={() => setOpen(null)} onAction={onAction} canRun={canRun} />
    </View>
  );
}

function TabButton({ icon, label, on, onPress }: { icon: 'bookmark' | 'heart'; label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: on }}
      accessibilityLabel={label}
      onPress={onPress}
      style={[s.tab, on && s.tabOn]}
    >
      <Icon name={icon} size={20} color={on ? colors.ink : colors.muted} fill={on ? colors.ink : 'none'} />
      <Text style={[s.tabText, on && s.tabTextOn]}>{label}</Text>
    </Pressable>
  );
}

// Square preview of a post, like a tile on an Instagram profile.
function Thumb({ post, size, onPress }: { post: Post; size: number; onPress: () => void }) {
  const m = post.media;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Open post: ${post.caption.slice(0, 80)}`}
      onPress={onPress}
      style={({ pressed }) => [s.thumb, { width: size, height: size }, pressed && s.pressed]}
    >
      {m.kind === 'photo' ? (
        <Image source={m.source} style={s.fill} resizeMode="cover" />
      ) : m.kind === 'video' ? (
        <View style={[s.fill, s.videoThumb]}>
          <Icon name="play" size={30} color={colors.surface} fill={colors.surface} />
        </View>
      ) : (
        <View style={[s.fill, s.textThumb, { backgroundColor: m.background ?? '#F7F4EC' }]}>
          <Text style={[s.textThumbText, { color: m.ink ?? colors.ink }]} numberOfLines={4}>
            {post.caption}
          </Text>
        </View>
      )}
      {m.kind === 'video' && (
        <View style={s.badge}>
          <Icon name="play" size={12} color={colors.surface} fill={colors.surface} />
        </View>
      )}
    </Pressable>
  );
}

// Shows one saved or liked post in full, where it can be unliked or unsaved.
function PostModal({
  post,
  title,
  onClose,
  onAction,
  canRun,
}: {
  post: Post | null;
  title: string;
  onClose: () => void;
  onAction: (a: FeedAction) => void;
  canRun: (a: FeedAction) => boolean;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={!!post} animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={[s.modal, { paddingTop: insets.top }]}>
        <View style={s.modalBar}>
          <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={onClose} hitSlop={12} style={s.modalBack}>
            <Text style={s.modalBackText}>‹</Text>
          </Pressable>
          <Text style={s.modalTitle}>{title}</Text>
          <View style={s.modalBack} />
        </View>
        <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + space.lg }}>
          {post && <PostCard post={post} onAction={onAction} canRun={canRun} />}
        </ScrollView>
      </View>
    </Modal>
  );
}

const GAP = 2;

const s = StyleSheet.create({
  wrap: { backgroundColor: colors.surface, borderRadius: radius.lg, overflow: 'hidden' },
  tabs: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  tab: {
    flex: 1,
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderBottomWidth: 1.5,
    borderBottomColor: 'transparent',
  },
  tabOn: { borderBottomColor: colors.ink },
  tabText: { fontSize: 14, fontWeight: '600', color: colors.muted },
  tabTextOn: { color: colors.ink },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP, minHeight: 1 },
  thumb: { backgroundColor: colors.field },
  fill: { width: '100%', height: '100%' },
  pressed: { opacity: 0.75 },
  videoThumb: { backgroundColor: colors.dark, alignItems: 'center', justifyContent: 'center' },
  textThumb: { padding: space.sm, justifyContent: 'center' },
  textThumbText: { fontSize: 12, lineHeight: 15, fontWeight: '700', textAlign: 'center' },
  badge: { position: 'absolute', top: 6, right: 6 },
  empty: { alignItems: 'center', gap: space.xs, paddingVertical: space.xl, paddingHorizontal: space.xl },
  emptyTitle: { fontSize: 16, fontWeight: '600', color: colors.ink, marginTop: space.xs },
  emptyText: { fontSize: 14, color: colors.muted, textAlign: 'center' },
  modal: { flex: 1, backgroundColor: colors.surface },
  modalBar: { height: 48, flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  modalBack: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  modalBackText: { fontSize: 32, lineHeight: 34, color: colors.ink },
  modalTitle: { flex: 1, textAlign: 'center', fontSize: 16, fontWeight: '700', color: colors.ink },
});
