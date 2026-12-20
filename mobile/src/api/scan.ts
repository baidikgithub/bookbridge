import type { Photo, ScanResult } from '../types';
import { request } from './client';

export const scanApi = {
  // Catalogue details for an ISBN (Open Library, then Google Books). 404 if unknown.
  lookupIsbn: (isbn: string) =>
    request<{ data: ScanResult }>(`/scan/isbn/${encodeURIComponent(isbn)}`).then(r => r.data),
  // Reads a cover photo; if the cover shows an ISBN, the catalogue's details win.
  scanCover: (photo: Photo) => {
    const form = new FormData();
    form.append('file', { uri: photo.uri, type: photo.type ?? 'image/jpeg', name: photo.fileName ?? 'cover.jpg' } as any);
    return request<{ data: ScanResult }>('/scan/cover', { method: 'POST', body: form, headers: {} }, true).then(r => r.data);
  },
};
