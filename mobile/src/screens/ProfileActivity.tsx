import React, { useImperativeHandle } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { api } from '../api';
import { Bar, Cover, Row, Section, StateView } from '../components';
import { space, type } from '../constants/theme';
import { useAsync } from '../hooks';
import type { Nav, User } from '../types';
import { coverColor, donationPerson, gradeLabel, shortDate } from '../utils';

export type ProfileActivityHandle = { reload: () => void };

// By subject, Recently added and Recent donations, shown on the Profile screen.
export function ProfileActivity({
  nav,
  user,
  ref,
}: {
  nav: Nav;
  user: User;
  ref?: React.Ref<ProfileActivityHandle>;
}) {
  const { data, error, loading, reload } = useAsync(
    () =>
      Promise.all([api.stats(1), api.listBooks({ limit: 3 }), api.listDonations({ limit: 3 })]).then(
        ([stats, books, donations]) => ({ stats, recent: books.data, donations: donations.data }),
      ),
    [],
  );
  useImperativeHandle(ref, () => ({ reload }), [reload]);

  const admin = user.role === 'admin';
  const stats = data?.stats;

  if (!stats) {
    return <StateView loading={loading} error={error} onRetry={reload} />;
  }
  if (stats.titles === 0) {
    return <StateView empty="No books yet. Add your first book to get started." />;
  }

  const topSubjects = stats.by_subject.slice(0, 4);
  const max = topSubjects[0]?.count || 1;
  const recent = data.recent;
  const donations = data.donations;

  return (
    <>
      <Section header="By subject" action={admin ? { label: 'Reports', onPress: () => nav.tab('Reports') } : undefined}>
        <View style={s.subjects}>
          {topSubjects.map(({ label, count }) => (
            <View key={label} style={s.subjectRow}>
              <Text style={[type.subhead, s.subjectName]} numberOfLines={1}>
                {label}
              </Text>
              <Bar pct={(count / max) * 100} />
              <Text style={[type.subhead, s.subjectNum]}>{count.toLocaleString()}</Text>
            </View>
          ))}
        </View>
      </Section>

      <Section header="Recently added" action={{ label: 'See All', onPress: () => nav.tab('Inventory') }}>
        {recent.map((b, i) => (
          <Row
            key={b.id}
            leading={<Cover color={coverColor(b)} uri={b.cover_url} w={32} h={44} />}
            title={b.title}
            subtitle={`${b.subject ?? 'No subject'} · ${gradeLabel(b)} · ×${b.quantity}`}
            onPress={() => nav.push({ name: 'Detail', bookId: b.id })}
            last={i === recent.length - 1}
          />
        ))}
      </Section>

      <Section header="Recent donations" action={{ label: 'See All', onPress: () => nav.push({ name: 'Donations' }) }}>
        {donations.length === 0 ? (
          <Row title="No donations recorded yet" last />
        ) : (
          donations.map((d, i) => (
            <Row
              key={d.id}
              title={d.book_title}
              subtitle={`${donationPerson(d)} · Grade ${d.grade} · ${d.school}`}
              value={shortDate(d.donated_on)}
              onPress={() => nav.push({ name: 'Detail', bookId: d.book_id })}
              last={i === donations.length - 1}
            />
          ))
        )}
      </Section>
    </>
  );
}

const s = StyleSheet.create({
  subjects: { padding: space.lg, gap: space.md },
  subjectRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  subjectName: { width: 110 },
  subjectNum: { width: 44, textAlign: 'right', fontWeight: '600', fontVariant: ['tabular-nums'] },
});
