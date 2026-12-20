import React, { useState } from 'react';
import { Alert, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Icon, NavBar, type IconName } from '../components';
import { colors, radius, space, type } from '../constants/theme';
import { useFeed } from '../state/feed';
import type { Nav, Route, User } from '../types';
import { initials } from '../utils';

type Item = { icon: IconName; title: string; subtitle?: string; value?: string; route: Route };
type Group = { header: string; items: Item[] };

// "Settings and activity", opened from the ☰ button on the Profile tab, in the style of Instagram.
export function SettingsScreen({ nav, user, onSignOut, top }: { nav: Nav; user: User; onSignOut: () => void; top: number }) {
  const feed = useFeed();
  const [query, setQuery] = useState('');

  const groups: Group[] = [
    {
      header: 'Your activity',
      items: [
        { icon: 'bookmark', title: 'Saved', value: String(feed.savedPosts.length), route: { name: 'Saved' } },
        { icon: 'heart', title: 'Liked', value: String(feed.likedPosts.length), route: { name: 'Liked' } },
      ],
    },
    {
      header: 'How you use Book Bridge',
      items: [
        { icon: 'book', title: 'My Books', subtitle: 'Books with you, and passing them on', route: { name: 'MyBooks' } },
        { icon: 'gift', title: 'Donations', route: { name: 'Donations' } },
        { icon: 'box', title: 'Collection drives', route: { name: 'Drives' } },
      ],
    },
    ...(user.role === 'admin'
      ? [{ header: 'Admin', items: [{ icon: 'users' as IconName, title: 'Users and roles', route: { name: 'Users' } as Route }] }]
      : []),
  ];

  const q = query.trim().toLowerCase();
  const matches = (text: string) => !q || text.toLowerCase().includes(q);
  const visible = groups
    .map(g => ({ ...g, items: g.items.filter(i => matches(`${i.title} ${i.subtitle ?? ''} ${g.header}`)) }))
    .filter(g => g.items.length > 0);
  const showAccount = matches('Edit profile account name bio photo email');
  const showSignOut = matches('Log out sign out');

  const confirmSignOut = () =>
    Alert.alert('Log out?', 'You’ll need your email and password to sign in again.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Log out', style: 'destructive', onPress: onSignOut },
    ]);

  return (
    <View style={[s.root, { paddingTop: top }]}>
      <NavBar title="Settings and activity" onBack={nav.back} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.content}>
        <View style={s.search}>
          <Icon name="search" size={18} color={colors.muted} />
          <TextInput
            accessibilityLabel="Search settings"
            value={query}
            onChangeText={setQuery}
            placeholder="Search"
            placeholderTextColor={colors.muted}
            style={s.searchInput}
            autoCorrect={false}
            clearButtonMode="while-editing"
          />
        </View>

        {showAccount && (
          <View>
            <Text style={s.header}>Your account</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Edit profile"
              onPress={() => nav.push({ name: 'EditProfile' })}
              style={({ pressed }) => [s.item, pressed && s.pressed]}
            >
              <View style={s.avatar}>
                {user.profileImage ? (
                  <Image source={{ uri: user.profileImage }} style={s.avatarImage} />
                ) : (
                  <Text style={s.avatarText}>{initials(user.name) || '?'}</Text>
                )}
              </View>
              <View style={s.itemMain}>
                <Text style={s.itemTitle}>Edit profile</Text>
                <Text style={s.itemSubtitle} numberOfLines={1}>Name, email, bio, photo and interests</Text>
              </View>
              <Icon name="chevronRight" size={18} color={colors.faint} />
            </Pressable>
          </View>
        )}

        {visible.map(g => (
          <View key={g.header}>
            <View style={s.divider} />
            <Text style={s.header}>{g.header}</Text>
            {g.items.map(i => (
              <Pressable
                key={i.title}
                accessibilityRole="button"
                accessibilityLabel={i.value ? `${i.title}, ${i.value}` : i.title}
                onPress={() => nav.push(i.route)}
                style={({ pressed }) => [s.item, pressed && s.pressed]}
              >
                <View style={s.iconBox}>
                  <Icon name={i.icon} size={24} color={colors.ink} />
                </View>
                <View style={s.itemMain}>
                  <Text style={s.itemTitle}>{i.title}</Text>
                  {!!i.subtitle && <Text style={s.itemSubtitle} numberOfLines={1}>{i.subtitle}</Text>}
                </View>
                {!!i.value && <Text style={s.value}>{i.value}</Text>}
                <Icon name="chevronRight" size={18} color={colors.faint} />
              </Pressable>
            ))}
          </View>
        ))}

        {showSignOut && (
          <View>
            <View style={s.divider} />
            <Text style={s.header}>Login</Text>
            <Pressable accessibilityRole="button" onPress={confirmSignOut} style={({ pressed }) => [s.item, pressed && s.pressed]}>
              <View style={s.iconBox}>
                <Icon name="logout" size={24} color={colors.danger} />
              </View>
              <View style={s.itemMain}>
                <Text style={[s.itemTitle, { color: colors.danger }]}>Log out</Text>
                <Text style={s.itemSubtitle} numberOfLines={1}>{user.email}</Text>
              </View>
            </Pressable>
          </View>
        )}

        {!showAccount && visible.length === 0 && !showSignOut && <Text style={s.noResults}>No results for “{query.trim()}”</Text>}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  content: { paddingBottom: space.xl },
  search: {
    height: 38,
    marginHorizontal: space.gutter,
    marginTop: space.xs,
    marginBottom: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.field,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  searchInput: { flex: 1, paddingVertical: 0, fontSize: 16, color: colors.ink },
  divider: { height: 6, backgroundColor: colors.bg, marginTop: space.sm },
  header: { paddingHorizontal: space.gutter, paddingTop: space.md, paddingBottom: space.xs, fontSize: 14, fontWeight: '600', color: colors.muted },
  item: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.gutter, paddingVertical: space.sm },
  pressed: { backgroundColor: colors.field },
  iconBox: { width: 32, alignItems: 'center' },
  itemMain: { flex: 1, gap: 2 },
  itemTitle: { ...type.callout },
  itemSubtitle: { fontSize: 13, color: colors.muted },
  value: { fontSize: 15, color: colors.muted },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primaryFill, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  avatarImage: { width: '100%', height: '100%' },
  avatarText: { fontSize: 16, fontWeight: '700', color: colors.onPrimary },
  noResults: { padding: space.xl, textAlign: 'center', fontSize: 15, color: colors.muted },
});
