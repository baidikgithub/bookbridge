import React, { useRef, useState } from 'react';
import { Alert, Image, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { launchImageLibrary } from 'react-native-image-picker';
import { Card, Icon, Row, Section } from '../components';
import { colors, space, type } from '../constants/theme';
import { initials } from '../utils';
import type { Nav, User } from '../types';
import { ProfileActivity, type ProfileActivityHandle } from './ProfileActivity';
import { ProfilePosts } from './ProfilePosts';

export function ProfileScreen({ nav, user, onUserChange, onSignOut, top }: {
  nav: Nav;
  user: User;
  onUserChange: (user: User) => void;
  onSignOut: () => void;
  top: number;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [bio, setBio] = useState(user.bio ?? '');
  const [interests, setInterests] = useState((user.interests ?? []).join(', '));
  const role = user.role[0]!.toUpperCase() + user.role.slice(1);
  const activity = useRef<ProfileActivityHandle>(null);

  const confirmSignOut = () =>
    Alert.alert('Sign out?', 'You’ll need your email and password to sign in again.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign Out', style: 'destructive', onPress: onSignOut },
    ]);

  const choosePhoto = async () => {
    const result = await launchImageLibrary({ mediaType: 'photo', maxWidth: 1200, maxHeight: 1200, quality: 0.8, selectionLimit: 1 });
    const uri = result.assets?.[0]?.uri;
    if (uri) {
      onUserChange({ ...user, profileImage: uri });
    } else if (result.errorMessage) {
      Alert.alert('Could not open photos', result.errorMessage);
    }
  };

  const saveProfile = () => {
    const cleanName = name.trim();
    const cleanEmail = email.trim();
    if (!cleanName || !cleanEmail) {
      Alert.alert('Missing details', 'Name and email can’t be blank.');
      return;
    }
    onUserChange({
      ...user,
      name: cleanName,
      email: cleanEmail,
      bio: bio.trim(),
      interests: interests.split(',').map(item => item.trim()).filter(Boolean),
    });
    setEditing(false);
  };

  return (
    <ScrollView
      style={s.root}
      contentContainerStyle={[s.content, { paddingTop: top }]}
      keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={false} onRefresh={() => activity.current?.reload()} />}
    >
      <View style={s.topbar}>
        <Text style={type.title2}>Profile</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={editing ? 'Save profile' : 'Edit profile'} onPress={editing ? saveProfile : () => setEditing(true)} style={s.editButton}>
          <Icon name={editing ? 'check' : 'pencil'} size={19} color={colors.primary} />
          <Text style={s.editLabel}>{editing ? 'Save' : 'Edit'}</Text>
        </Pressable>
      </View>

      <Card style={s.profileCard}>
        <View style={s.cover} />
        <View style={s.profileMain}>
          <Pressable accessibilityRole="button" accessibilityLabel="Change profile photo" onPress={choosePhoto} style={s.avatarButton}>
            {user.profileImage ? (
              <Image source={{ uri: user.profileImage }} style={s.avatarImage} />
            ) : (
              <Text style={s.initials}>{initials(user.name) || '?'}</Text>
            )}
            <View style={s.cameraBadge}><Icon name="photo" size={16} color={colors.surface} /></View>
          </Pressable>

          {editing ? (
            <View style={s.form}>
              <Text style={s.fieldLabel}>Name</Text>
              <TextInput accessibilityLabel="Name" value={name} onChangeText={setName} style={s.input} autoCapitalize="words" />
              <Text style={s.fieldLabel}>Email</Text>
              <TextInput accessibilityLabel="Email" value={email} onChangeText={setEmail} style={s.input} keyboardType="email-address" autoCapitalize="none" />
              <Text style={s.fieldLabel}>Bio</Text>
              <TextInput accessibilityLabel="Bio" value={bio} onChangeText={setBio} style={[s.input, s.bioInput]} placeholder="Tell your community about yourself" placeholderTextColor={colors.muted} multiline maxLength={300} textAlignVertical="top" />
              <Text style={s.fieldLabel}>Interests</Text>
              <TextInput accessibilityLabel="Interests" value={interests} onChangeText={setInterests} style={s.input} placeholder="Reading, mentoring, literacy" placeholderTextColor={colors.muted} />
              <Text style={s.helper}>Separate interests with commas.</Text>
            </View>
          ) : (
            <View style={s.profileInfo}>
              <Text style={s.name}>{user.name}</Text>
              <Text style={s.role}>{role} · Book Bridge</Text>
              <Text style={s.email}>{user.email}</Text>
              {!!user.bio && <Text style={s.bio}>{user.bio}</Text>}
              {!!user.interests?.length && (
                <View style={s.interests}>
                  {user.interests.map((interest, index) => <Text key={`${interest}-${index}`} style={s.interestChip}>{interest}</Text>)}
                </View>
              )}
              {!user.bio && !user.interests?.length && <Text style={s.prompt}>Add a bio and interests to introduce yourself.</Text>}
            </View>
          )}
        </View>
      </Card>

      <Section header="Account">
        <Row title="Email" subtitle={user.email} last />
      </Section>

      <Section header="Your Book Bridge">
        <Row title="My Books" subtitle="Books with you, and passing them on" onPress={() => nav.push({ name: 'MyBooks' })} />
        <Row title="Donations" onPress={() => nav.push({ name: 'Donations' })} />
        <Row title="Collection drives" onPress={() => nav.push({ name: 'Drives' })} last={user.role !== 'admin'} />
        {user.role === 'admin' && <Row title="Users and roles" onPress={() => nav.push({ name: 'Users' })} last />}
      </Section>

      <ProfilePosts nav={nav} user={user} />

      <ProfileActivity nav={nav} user={user} ref={activity} />

      <Card>
        <Pressable accessibilityRole="button" onPress={confirmSignOut} style={({ pressed }) => [s.signOut, pressed && { backgroundColor: colors.field }]}>
          <Text style={s.signOutText}>Sign Out</Text>
        </Pressable>
      </Card>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: space.gutter, paddingBottom: space.xl, gap: space.lg },
  topbar: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  editButton: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: space.sm },
  editLabel: { color: colors.primary, fontSize: 15, fontWeight: '700' },
  profileCard: { padding: 0, overflow: 'hidden' },
  cover: { width: '100%', height: 112, backgroundColor: colors.primarySoft, borderBottomWidth: 1, borderBottomColor: colors.border },
  profileMain: { paddingHorizontal: space.lg, paddingBottom: space.lg },
  avatarButton: { width: 92, height: 92, marginTop: -46, marginBottom: space.sm, borderRadius: 46, borderWidth: 4, borderColor: colors.surface, backgroundColor: colors.primaryFill, alignItems: 'center', justifyContent: 'center' },
  avatarImage: { width: '100%', height: '100%', borderRadius: 46 },
  initials: { fontSize: 30, fontWeight: '700', color: colors.onPrimary },
  cameraBadge: { position: 'absolute', right: -2, bottom: -1, width: 30, height: 30, borderRadius: 15, borderWidth: 2, borderColor: colors.surface, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  profileInfo: { gap: 5 },
  name: { fontSize: 23, lineHeight: 29, fontWeight: '700', color: colors.ink },
  role: { fontSize: 15, color: colors.inkSoft },
  email: { fontSize: 14, color: colors.muted },
  bio: { marginTop: space.sm, fontSize: 15, lineHeight: 21, color: colors.ink },
  prompt: { marginTop: space.sm, fontSize: 14, color: colors.muted },
  interests: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.sm },
  interestChip: { overflow: 'hidden', borderRadius: 18, paddingHorizontal: 11, paddingVertical: 6, color: colors.primaryInk, backgroundColor: colors.primarySoft, fontSize: 13, fontWeight: '600' },
  form: { gap: 6, paddingTop: space.xs },
  fieldLabel: { marginTop: space.xs, fontSize: 13, fontWeight: '600', color: colors.inkSoft },
  input: { width: '100%', minHeight: 44, paddingHorizontal: 12, paddingVertical: 10, borderWidth: 1, borderColor: colors.border, borderRadius: 9, backgroundColor: colors.surface, color: colors.ink, fontSize: 15 },
  bioInput: { minHeight: 92 },
  helper: { fontSize: 12, color: colors.muted },
  signOut: { minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingVertical: 11 },
  signOutText: { fontSize: 17, color: colors.danger },
});
