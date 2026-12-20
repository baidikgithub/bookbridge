import React, { useEffect, useRef, useState } from 'react';
import { Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { launchCamera, launchImageLibrary, type ImagePickerResponse } from 'react-native-image-picker';
import { api, ApiError } from '../api';
import { Banner, Field, Icon, NavBar, OptionSheet, PrimaryButton, Section, SelectRow, Stepper, TextButton } from '../components';
import { CONDITIONS, SUBJECTS } from '../constants';
import { colors, hairline, radius, space, type } from '../constants/theme';
import { useAsync } from '../hooks';
import type { Nav, Photo, ScanResult } from '../types';

const SUBJECT_OPTIONS = SUBJECTS.map(x => ({ value: x, label: x }));
const CONDITION_OPTIONS = CONDITIONS.map(x => ({ value: x, label: x }));
// Kindergarten (0) to grade 12, picked from a list so the numbers are always valid.
const GRADE_OPTIONS = Array.from({ length: 13 }, (_, g) => ({ value: g, label: g === 0 ? 'Kindergarten' : `Grade ${g}` }));

// New-book form. A scanned barcode or cover photo prefills the empty fields; the person checks and saves.
export function ReviewScreen({
  nav,
  top,
  bottom,
  isbn: scannedIsbn,
  photo: initialPhoto,
}: {
  nav: Nav;
  top: number;
  bottom: number;
  isbn?: string;
  photo?: Photo;
}) {
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [isbn, setIsbn] = useState(scannedIsbn ?? '');
  const [photo, setPhoto] = useState<Photo | undefined>(initialPhoto);
  const [driveId, setDriveId] = useState<number | null>(null);
  const drives = useAsync(() => api.listDrives(), []);
  const [language, setLanguage] = useState('English');
  const [gradeFrom, setGradeFrom] = useState('');
  const [gradeTo, setGradeTo] = useState('');
  const [description, setDescription] = useState('');
  const [subject, setSubject] = useState<string | null>(null);
  const [condition, setCondition] = useState<string | null>(null);
  const [qty, setQty] = useState(1);
  const [saving, setSaving] = useState<false | 'photo' | 'book'>(false);
  const [error, setError] = useState<string | null>(null);
  const [duplicateId, setDuplicateId] = useState<number | null>(null);
  // Cover image from the book catalogue, used when there's no photo of our own.
  const [catalogCover, setCatalogCover] = useState<string | null>(null);
  const [photoMenu, setPhotoMenu] = useState(false);
  const [scan, setScan] = useState<{ tone: 'notice' | 'ok'; text: string } | null>(null);
  const scanId = useRef(0); // ignores a scan that finishes after a newer one started

  // Fills only fields that are still empty, so nothing the person typed is overwritten.
  const prefill = (r: ScanResult) => {
    const keep = (value: string | undefined) => (prev: string) => (prev.trim() === '' && value ? value : prev);
    setTitle(keep(r.title));
    setAuthor(keep(r.author));
    setIsbn(keep(r.isbn));
    setDescription(keep(r.description));
    setGradeFrom(keep(r.grade_from?.toString()));
    setGradeTo(keep(r.grade_to?.toString()));
    // Language starts as "English"; only replace that default.
    setLanguage(prev => (r.language && prev.trim() === 'English' ? r.language : prev));
    if (r.subject && (SUBJECTS as readonly string[]).includes(r.subject)) {
      setSubject(prev => prev ?? r.subject!);
    }
    if (r.cover_url) {
      setCatalogCover(r.cover_url);
    }
  };

  const runScan = async (kind: 'isbn' | 'cover', work: () => Promise<ScanResult>) => {
    const id = ++scanId.current;
    setScan({ tone: 'notice', text: kind === 'isbn' ? 'Looking up this ISBN…' : 'Reading the cover…' });
    try {
      const r = await work();
      if (id !== scanId.current) {
        return;
      }
      prefill(r);
      const found = r.title || r.author || r.isbn;
      setScan(
        !found
          ? { tone: 'notice', text: 'Couldn’t pick out any details. Fill them in below.' }
          : r.source === 'ocr'
            ? { tone: 'notice', text: 'Filled in from the cover photo. Text recognition can misread covers, so check each field.' }
            : { tone: 'ok', text: 'Filled in from the book catalogue. Check the details before saving.' },
      );
    } catch (e) {
      if (id !== scanId.current) {
        return;
      }
      const notFound = e instanceof ApiError && e.status === 404;
      setScan({
        tone: 'notice',
        text: notFound
          ? 'This ISBN isn’t in the book catalogue. Fill in the details below.'
          : `Couldn’t ${kind === 'isbn' ? 'look up the ISBN' : 'read the cover'} (${e instanceof Error ? e.message : String(e)}). Fill in the details below.`,
      });
    }
  };
  const scanCover = (p: Photo) => runScan('cover', () => api.scanCover(p));

  // Prefill once from whatever the Scan screen passed in.
  useEffect(() => {
    if (scannedIsbn) {
      runScan('isbn', () => api.lookupIsbn(scannedIsbn));
    } else if (initialPhoto) {
      scanCover(initialPhoto);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Both open in place, so anything already typed in the form is kept.
  const opts = { mediaType: 'photo', maxWidth: 1600, maxHeight: 1600, quality: 0.8 } as const;
  const pickPhoto = async () => applyPicked(await launchImageLibrary({ ...opts, selectionLimit: 1 }));
  const takePhoto = async () => applyPicked(await launchCamera({ ...opts, saveToPhotos: false }));
  const applyPicked = (res: ImagePickerResponse) => {
    const a = res.assets?.[0];
    if (a?.uri) {
      const p = { uri: a.uri, type: a.type, fileName: a.fileName };
      setPhoto(p);
      scanCover(p);
    } else if (res.errorMessage) {
      setError(res.errorMessage);
    }
  };

  const num = (v: string) => (v.trim() === '' ? undefined : Number(v));

  const save = async () => {
    if (saving) {
      return;
    }
    if (!title.trim()) {
      setError('Title is required.');
      return;
    }
    if (gradeFrom !== '' && gradeTo !== '' && Number(gradeFrom) > Number(gradeTo)) {
      setError('“Grade From” can’t be higher than “Grade To”.');
      return;
    }
    setSaving(photo ? 'photo' : 'book');
    setError(null);
    setDuplicateId(null);
    try {
      const coverUrl = photo ? await api.uploadImage(photo) : catalogCover ?? undefined;
      setSaving('book');
      const book = await api.createBook({
        title: title.trim(),
        author: author.trim() || undefined,
        isbn: isbn.trim() || undefined,
        language: language.trim() || undefined,
        subject: subject ?? undefined,
        condition: condition ?? undefined,
        grade_from: num(gradeFrom),
        grade_to: num(gradeTo),
        quantity: qty,
        description: description.trim() || undefined,
        cover_url: coverUrl,
        drive_id: driveId ?? undefined,
      });
      nav.finishAdd({ name: 'Detail', bookId: book.id });
    } catch (e) {
      if (e instanceof ApiError && e.status === 409 && e.body?.existing_id) {
        setDuplicateId(e.body.existing_id);
      } else {
        setError(e instanceof Error ? e.message : String(e));
      }
    } finally {
      setSaving(false);
    }
  };

  const canAdd = title.trim() !== '' && !saving;
  const cover = photo?.uri ?? catalogCover ?? undefined;
  const photoActions = [
    { value: 'take', label: 'Take Photo' },
    { value: 'pick', label: 'Choose from Library' },
    ...(photo || catalogCover ? [{ value: 'remove', label: 'Remove Photo', destructive: true }] : []),
  ];
  const onPhotoAction = (a: string) => {
    setPhotoMenu(false);
    if (a === 'take') {
      takePhoto();
    } else if (a === 'pick') {
      pickPhoto();
    } else {
      setPhoto(undefined);
      setCatalogCover(null);
    }
  };

  return (
    <KeyboardAvoidingView style={[s.root, { paddingTop: top }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <NavBar
        title="New Book"
        onBack={nav.back}
        backLabel="Cancel"
        right={<TextButton label={saving ? 'Adding…' : 'Add'} bold disabled={!canAdd} onPress={save} />}
      />

      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        {duplicateId != null && (
          <Banner
            text="Already in inventory. A book with this ISBN exists — tap to open it and update its quantity."
            onPress={() => nav.push({ name: 'Detail', bookId: duplicateId })}
          />
        )}
        {error && <Banner tone="error" text={error} />}
        {scan && <Banner tone={scan.tone} text={scan.text} />}

        {/* Cover, centred like the photo on an iOS contact card */}
        <View style={s.coverBlock}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={cover ? 'Cover photo. Change or remove it' : 'Add a cover photo'}
            onPress={() => setPhotoMenu(true)}
            style={({ pressed }) => [s.cover, pressed && s.pressed]}
          >
            {cover ? (
              <Image source={{ uri: cover }} style={s.coverImage} resizeMode="cover" />
            ) : (
              <Icon name="photo" size={34} color={colors.faint} />
            )}
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => setPhotoMenu(true)} hitSlop={8}>
            <Text style={s.coverLink}>{cover ? 'Edit Photo' : 'Add Photo'}</Text>
          </Pressable>
        </View>

        <Section header="Book">
          <Field label="Title" value={title} onChange={setTitle} placeholder="Required" autoCapitalize="words" />
          <Field label="Author" value={author} onChange={setAuthor} placeholder="Optional" autoCapitalize="words" />
          <Field label="ISBN" value={isbn} onChange={setIsbn} placeholder="Optional" keyboard="numbers-and-punctuation" />
          <Field label="Language" value={language} onChange={setLanguage} placeholder="English" last />
        </Section>

        <Section header="Details">
          <SelectRow label="Subject" options={SUBJECT_OPTIONS} value={subject ?? undefined} onChange={v => setSubject(v ?? null)} />
          <SelectRow label="Condition" options={CONDITION_OPTIONS} value={condition ?? undefined} onChange={v => setCondition(v ?? null)} last />
        </Section>

        <Section header="Stock" footer="Grades run from kindergarten to 12.">
          <SelectRow
            label="Grade From"
            options={GRADE_OPTIONS}
            noneLabel="Not set"
            value={gradeFrom === '' ? undefined : Number(gradeFrom)}
            onChange={v => setGradeFrom(v === undefined ? '' : String(v))}
          />
          <SelectRow
            label="Grade To"
            options={GRADE_OPTIONS}
            noneLabel="Not set"
            value={gradeTo === '' ? undefined : Number(gradeTo)}
            onChange={v => setGradeTo(v === undefined ? '' : String(v))}
          />
          <View style={s.qtyRow}>
            <Text style={[type.body, s.flex]}>Quantity</Text>
            <Text style={[type.body, s.qty]}>{qty}</Text>
            <Stepper value={qty} onChange={setQty} />
          </View>
        </Section>

        {(drives.data?.length ?? 0) > 0 && (
          <Section header="Collection drive">
            <SelectRow
              label="Drive"
              options={drives.data!.map(d => ({ value: d.id, label: d.name }))}
              value={driveId ?? undefined}
              onChange={v => setDriveId(v ?? null)}
              last
            />
          </Section>
        )}

        <Section header="Description">
          <TextInput
            accessibilityLabel="Description"
            value={description}
            onChangeText={setDescription}
            placeholder="Short summary of the book"
            placeholderTextColor={colors.faint}
            multiline
            style={s.desc}
          />
        </Section>
      </ScrollView>

      <View style={[s.footer, { paddingBottom: bottom + space.md }]}>
        <PrimaryButton label={saving === 'photo' ? 'Uploading photo…' : saving ? 'Adding…' : 'Add'} onPress={save} disabled={!canAdd} />
      </View>

      <OptionSheet
        visible={photoMenu}
        title="Cover Photo"
        items={photoActions}
        showCheck={false}
        onPick={onPhotoAction}
        onClose={() => setPhotoMenu(false)}
      />
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.gutter, paddingTop: space.sm, gap: space.xl },
  flex: { flex: 1 },
  pressed: { opacity: 0.7 },
  coverBlock: { alignItems: 'center', gap: space.sm, paddingTop: space.sm },
  cover: {
    width: 104,
    height: 144,
    borderRadius: radius.md,
    backgroundColor: colors.field,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  coverImage: { width: '100%', height: '100%' },
  coverLink: { fontSize: 15, fontWeight: '600', color: colors.primary },
  qtyRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, minHeight: 50 },
  qty: { minWidth: 20, textAlign: 'right', fontVariant: ['tabular-nums'], color: colors.muted },
  desc: { minHeight: 96, fontSize: 17, lineHeight: 22, color: colors.ink, padding: space.lg, paddingTop: space.md, textAlignVertical: 'top' },
  footer: { paddingHorizontal: space.gutter, paddingTop: space.md, borderTopWidth: hairline, borderTopColor: colors.line, backgroundColor: colors.bg },
});
