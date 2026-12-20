import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import type { ReactionKind } from '../api/feed';
import { POSTS, type Post } from '../constants/feed';

// Likes, saves and story views for the Home feed, shared by Home, the story viewer and Profile.
// Taps update the screen straight away and are saved on the server in the background; if
// saving fails, the change is undone.

type FeedState = {
  ready: boolean;
  isLiked: (id: string) => boolean;
  isSaved: (id: string) => boolean;
  isViewed: (id: string) => boolean;
  likeCount: (post: Post) => number;
  setLiked: (id: string, on: boolean) => void;
  setSaved: (id: string, on: boolean) => void;
  markViewed: (id: string) => void;
  likedPosts: Post[]; // newest like first
  savedPosts: Post[]; // newest save first
};

const FeedContext = createContext<FeedState | null>(null);

export function useFeed(): FeedState {
  const ctx = useContext(FeedContext);
  if (!ctx) {
    throw new Error('useFeed must be used inside <FeedProvider>');
  }
  return ctx;
}

type Lists = Record<ReactionKind, string[]>;
const EMPTY: Lists = { like: [], save: [], view: [] };

export function FeedProvider({ children }: { children: React.ReactNode }) {
  const [lists, setLists] = useState<Lists>(EMPTY);
  // Likes from everyone, as the server last reported them; the user's own pending change is
  // applied on top in likeCount().
  const [serverCounts, setServerCounts] = useState<Record<string, number>>({});
  const [serverLiked, setServerLiked] = useState<Set<string>>(new Set());
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let alive = true;
    api
      .getReactions()
      .then(r => {
        if (!alive) {
          return;
        }
        setLists({ like: r.liked, save: r.saved, view: r.viewed });
        setServerCounts(r.like_counts);
        setServerLiked(new Set(r.liked));
      })
      .catch(() => {}) // the feed still works; reactions just start empty
      .finally(() => alive && setReady(true));
    return () => {
      alive = false;
    };
  }, []);

  const change = useCallback((kind: ReactionKind, id: string, on: boolean) => {
    const apply = (want: boolean) =>
      setLists(prev => {
        const without = prev[kind].filter(x => x !== id);
        return { ...prev, [kind]: want ? [id, ...without] : without };
      });
    apply(on);
    api.react(id, kind, on).catch(() => apply(!on));
  }, []);

  const value = useMemo<FeedState>(() => {
    const sets = { like: new Set(lists.like), save: new Set(lists.save), view: new Set(lists.view) };
    const byId = new Map(POSTS.map(p => [p.id, p]));
    const posts = (ids: string[]) => ids.map(id => byId.get(id)).filter((p): p is Post => !!p);
    return {
      ready,
      isLiked: id => sets.like.has(id),
      isSaved: id => sets.save.has(id),
      isViewed: id => sets.view.has(id),
      likeCount: post => {
        const others = (serverCounts[post.id] ?? 0) - (serverLiked.has(post.id) ? 1 : 0);
        return post.likes + Math.max(0, others) + (sets.like.has(post.id) ? 1 : 0);
      },
      setLiked: (id, on) => sets.like.has(id) !== on && change('like', id, on),
      setSaved: (id, on) => sets.save.has(id) !== on && change('save', id, on),
      markViewed: id => !sets.view.has(id) && change('view', id, true),
      likedPosts: posts(lists.like),
      savedPosts: posts(lists.save),
    };
  }, [lists, serverCounts, serverLiked, ready, change]);

  return <FeedContext.Provider value={value}>{children}</FeedContext.Provider>;
}
