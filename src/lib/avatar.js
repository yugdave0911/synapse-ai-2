// src/lib/avatar.js
// The patient's own profile avatar: a resized photo (data URL) OR a chosen robot
// ("robot:<coachId>"). Stored per-user in localStorage and exposed through a tiny
// external store so the header + Profile update the instant it changes.
//
// NOTE: a true "AI cartoon of yourself from a photo" needs an image-generation
// model, which this app isn't wired to — so we offer a real photo, or a cute
// robot avatar as the cartoon alternative.
import { useSyncExternalStore } from 'react';
import { getUid } from './auth';

const keyFor = () => `synapse:avatar:${getUid()}`;
let cache;
let ready = false;
const listeners = new Set();

function read() {
  if (!ready) {
    try { cache = localStorage.getItem(keyFor()) || null; } catch { cache = null; }
    ready = true;
  }
  return cache;
}
export function setAvatar(value) {
  cache = value || null;
  ready = true;
  try {
    if (value) localStorage.setItem(keyFor(), value);
    else localStorage.removeItem(keyFor());
  } catch { /* ignore */ }
  listeners.forEach((l) => l());
}
function subscribe(l) { listeners.add(l); return () => listeners.delete(l); }
export function useAvatar() { return useSyncExternalStore(subscribe, read, () => null); }
export const currentAvatar = () => read();

/** Read an image File → a centre-cropped square JPEG data URL (small, ~160px). */
export function fileToAvatar(file, size = 160) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith('image/')) { reject(new Error('Please choose an image.')); return; }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const canvas = document.createElement('canvas');
      canvas.width = size; canvas.height = size;
      const ctx = canvas.getContext('2d');
      const s = Math.min(img.width, img.height);
      ctx.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
      resolve(canvas.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read that image.')); };
    img.src = url;
  });
}
