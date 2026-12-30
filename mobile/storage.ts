import { useState } from 'react';
export function load<T>(key: string, otherwise: T): T {
  try {
    return JSON.parse(localStorage.getItem('stride.1.' + key) ?? 'null') ?? otherwise;
  } catch {
    return otherwise;
  }
}
export function store(key: string, value: unknown) {
  if (value === null) localStorage.removeItem('stride.1.' + key);
  else localStorage.setItem('stride.1.' + key, JSON.stringify(value));
}
export function useSaved<T>(key: string, initial: T) {
  const [value, set] = useState<T>(() => load(key, initial));
  return [
    value,
    (v: T) => {
      try {
        store(key, v);
        set(v);
      } catch {
        alert('Device storage unavailable. This change could not be saved.');
      }
    },
  ] as const;
}
