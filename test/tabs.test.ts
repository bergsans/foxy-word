import { expect, test } from 'vitest';
import { toTell } from '../src/renderer/ui/tabs';

test('files with the same name are told apart by their folders', () => {
  const told = toTell([
    { name: 'notes.md', path: '/home/fox/essays/notes.md', dirty: false }, { name: 'hats.md', path: '/home/fox/essays/hats.md', dirty: true },
    { name: 'notes.md', path: 'C:\\Users\\fox\\old\\notes.md', dirty: false }, { name: 'notes.md', dirty: true },
  ]);
  expect(told.map(({ folder }) => folder)).toEqual(['essays', undefined, 'old', undefined]);
});
