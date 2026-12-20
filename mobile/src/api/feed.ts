import { request } from './client';

export type ReactionKind = 'like' | 'save' | 'view';

// The signed-in user's likes, saves and story views (newest first), and everyone's like counts.
export type Reactions = {
  liked: string[];
  saved: string[];
  viewed: string[];
  like_counts: Record<string, number>;
};

export const feedApi = {
  getReactions: () => request<{ data: Reactions }>('/feed/reactions').then(r => r.data),
  react: (postId: string, kind: ReactionKind, on: boolean) =>
    request<null>(`/feed/posts/${encodeURIComponent(postId)}/${kind}`, { method: on ? 'PUT' : 'DELETE' }),
};
