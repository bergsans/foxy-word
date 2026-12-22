import { describe, expect, it } from 'vitest';
import { isCapsPress, withoutCaps } from '../src/renderer/keys';

const key = (name: string, more: Partial<KeyboardEvent> = {}) => ({ key: name, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, ...more });

describe('Caps Lock as Esc', () => {
  it('gives back the letters as they were meant', () => {
    expect(withoutCaps(key('A'), true)).toBe('a');
    expect(withoutCaps(key('Ö'), true)).toBe('ö');
    expect(withoutCaps(key('a', { shiftKey: true }), true)).toBe('A'); // Windows and Linux turn it round
    expect(withoutCaps(key('A', { shiftKey: true }), true)).toBeUndefined(); // A Mac does not
  });
  it('leaves everything else alone', () => {
    expect(withoutCaps(key('a'), true)).toBeUndefined();
    expect(withoutCaps(key('A', { shiftKey: true }), false)).toBeUndefined();
    expect(withoutCaps(key('S', { metaKey: true }), true)).toBeUndefined();
    expect(withoutCaps(key('Enter'), true)).toBeUndefined();
    expect(withoutCaps(key('7'), true)).toBeUndefined();
  });
  it('knows that a Mac reports every other press as the key going up', () => {
    expect([isCapsPress('keydown', true), isCapsPress('keyup', true)]).toEqual([true, true]);
    expect([isCapsPress('keydown', false), isCapsPress('keyup', false)]).toEqual([true, false]);
  });
});
