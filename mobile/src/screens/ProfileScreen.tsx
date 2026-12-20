import React, { useRef } from 'react';
import { Image, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Icon } from '../components';
import { colors, radius, space } from '../constants/theme';
import { initials } from '../utils';
import type { Nav, User } from '../types';
import { ProfileActivity, type ProfileActivityHandle } from './ProfileActivity';

// Profile tab, laid out like an Instagram profile. Saved, Liked, account settings and Log out
// live behind the ☰ button, in Settings and activity.
export function ProfileScreen({ nav, user, top }: { nav: Nav; user: User; top: number }) {
  const role = user.role[0]!.toUpperCase() + user.role.slice(1);
  const activity = useRef<ProfileActivityHandle>(null);

  return (
    <View style={[s.root, { paddingTop: top }]}>
      <View style={s.topbar}>
        <Text style={s.handle} numberOfLines={1}>{user.name}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Settings and activity"
          onPress={() => nav.push({ name: 'Settings' })}
          hitSlop={10}
          style={s.menuButton}
        >
          <Icon name="hamburger" size={26} color={colors.ink} strokeWidth={1.9} />
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={s.content}
        refreshControl={<RefreshControl refreshing={false} onRefresh={() => activity.current?.reload()} />}
      >
        <View style={s.header}>
          <Pressable accessibilityRole="button" accessibilityLabel="Edit profile" onPress={() => nav.push({ name: 'EditProfile' })} style={s.avatar}>
            {user.profileImage ? (
              <Image source={{ uri: user.profileImage }} style={s.avatarImage} />
            ) : (
              <Text style={s.initials}>{initials(user.name) || '?'}</Text>
            )}
          </Pressable>
          <View style={s.headerInfo}>
            <Text style={s.name} numberOfLines={2}>{user.name}</Text>
            <Text style={s.role}>{role} · Book Bridge</Text>
          </View>
        </View>

        <View style={s.about}>
          {!!user.bio && <Text style={s.bio}>{user.bio}</Text>}
          {!!user.interests?.length && (
            <View style={s.interests}>
              {user.interests.map((interest, index) => <Text key={`${interest}-${index}`} style={s.interestChip}>{interest}</Text>)}
            </View>
          )}
          {!user.bio && !user.interests?.length && <Text style={s.prompt}>Add a bio and interests to introduce yourself.</Text>}
        </View>

        <View style={s.actions}>
          <ActionButton label="Edit profile" onPress={() => nav.push({ name: 'EditProfile' })} />
          <ActionButton label="My books" onPress={() => nav.push({ name: 'MyBooks' })} />
        </View>

        <View style={s.activity}>
          <ProfileActivity nav={nav} user={user} ref={activity} />
        </View>
      </ScrollView>
    </View>
  );
}

function ActionButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [s.action, pressed && { opacity: 0.7 }]}>
      <Text style={s.actionText}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  topbar: { height: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.gutter, gap: space.md },
  handle: { flex: 1, fontSize: 22, fontWeight: '700', color: colors.ink },
  menuButton: { width: 40, height: 40, alignItems: 'flex-end', justifyContent: 'center' },
  content: { paddingHorizontal: space.gutter, paddingBottom: space.xl, gap: space.md },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.lg, paddingTop: space.xs },
  avatar: { width: 86, height: 86, borderRadius: 43, backgroundColor: colors.primaryFill, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  avatarImage: { width: '100%', height: '100%' },
  initials: { fontSize: 30, fontWeight: '700', color: colors.onPrimary },
  headerInfo: { flex: 1, gap: 3 },
  name: { fontSize: 18, lineHeight: 23, fontWeight: '700', color: colors.ink },
  role: { fontSize: 14, color: colors.muted },
  about: { gap: space.sm },
  bio: { fontSize: 15, lineHeight: 21, color: colors.ink },
  prompt: { fontSize: 14, color: colors.muted },
  interests: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  interestChip: { overflow: 'hidden', borderRadius: 18, paddingHorizontal: 11, paddingVertical: 6, color: colors.primaryInk, backgroundColor: colors.primarySoft, fontSize: 13, fontWeight: '600' },
  actions: { flexDirection: 'row', gap: space.sm },
  action: { flex: 1, height: 36, borderRadius: radius.md, backgroundColor: colors.field, alignItems: 'center', justifyContent: 'center' },
  actionText: { fontSize: 14, fontWeight: '600', color: colors.ink },
  activity: { gap: space.lg, marginTop: space.sm },
});
