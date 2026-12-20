import React, { useState } from 'react';
import { Alert, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { launchImageLibrary } from 'react-native-image-picker';
import { NavBar, TextButton } from '../components';
import { colors, space } from '../constants/theme';
import type { Nav, User } from '../types';
import { initials } from '../utils';

// Full-screen profile editor, in the style of Instagram's Edit profile. Nothing changes until Done.
export function EditProfileScreen({ nav, user, onUserChange, top }: { nav: Nav; user: User; onUserChange: (user: User) => void; top: number }) {
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [bio, setBio] = useState(user.bio ?? '');
  const [interests, setInterests] = useState((user.interests ?? []).join(', '));
  const [photo, setPhoto] = useState(user.profileImage);

  const choosePhoto = async () => {
    const result = await launchImageLibrary({ mediaType: 'photo', maxWidth: 1200, maxHeight: 1200, quality: 0.8, selectionLimit: 1 });
    const uri = result.assets?.[0]?.uri;
    if (uri) {
      setPhoto(uri);
    } else if (result.errorMessage) {
      Alert.alert('Could not open photos', result.errorMessage);
    }
  };

  const changePhoto = () => {
    if (!photo) {
      choosePhoto();
      return;
    }
    Alert.alert('Profile picture', undefined, [
      { text: 'Choose from library', onPress: choosePhoto },
      { text: 'Remove current picture', style: 'destructive', onPress: () => setPhoto(undefined) },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const save = () => {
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
      profileImage: photo,
    });
    nav.back();
  };

  return (
    <View style={[s.root, { paddingTop: top }]}>
      <NavBar title="Edit profile" onBack={nav.back} backLabel="Cancel" right={<TextButton label="Done" bold onPress={save} />} />
      <KeyboardAvoidingView style={s.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.content}>
          <Pressable accessibilityRole="button" accessibilityLabel="Edit picture" onPress={changePhoto} style={s.photoWrap}>
            <View style={s.avatar}>
              {photo ? <Image source={{ uri: photo }} style={s.avatarImage} /> : <Text style={s.initials}>{initials(name) || '?'}</Text>}
            </View>
            <Text style={s.photoLink}>Edit picture</Text>
          </Pressable>

          <Field label="Name" value={name} onChangeText={setName} autoCapitalize="words" />
          <Field label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" />
          <Field label="Bio" value={bio} onChangeText={setBio} placeholder="Tell your community about yourself" multiline maxLength={300} />
          <Field label="Interests" value={interests} onChangeText={setInterests} placeholder="Reading, mentoring, literacy" helper="Separate interests with commas." />
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

function Field({ label, helper, multiline, ...input }: React.ComponentProps<typeof TextInput> & { label: string; helper?: string }) {
  return (
    <View style={s.field}>
      <Text style={s.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={colors.muted}
        multiline={multiline}
        textAlignVertical={multiline ? 'top' : 'center'}
        style={[s.input, multiline && s.multiline]}
        {...input}
      />
      {!!helper && <Text style={s.helper}>{helper}</Text>}
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  content: { paddingHorizontal: space.gutter, paddingBottom: space.xl, gap: space.md },
  photoWrap: { alignItems: 'center', gap: space.sm, paddingVertical: space.lg },
  avatar: { width: 88, height: 88, borderRadius: 44, backgroundColor: colors.primaryFill, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  avatarImage: { width: '100%', height: '100%' },
  initials: { fontSize: 30, fontWeight: '700', color: colors.onPrimary },
  photoLink: { fontSize: 15, fontWeight: '600', color: colors.primary },
  field: { gap: 4 },
  label: { fontSize: 13, color: colors.muted },
  input: { minHeight: 48, paddingHorizontal: 12, paddingVertical: 12, borderWidth: 1, borderColor: colors.border, borderRadius: 12, color: colors.ink, fontSize: 16 },
  multiline: { minHeight: 96 },
  helper: { fontSize: 12, color: colors.muted },
});
