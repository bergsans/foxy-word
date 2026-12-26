import { describe, expect, it } from 'vitest';
import { above, resolveName } from '../src/shared/paths';

describe('paths', () => {
  it('finds the folder above', () => {
    expect(above('/a/b/c.md')).toBe('/a/b');
    expect(above('/a')).toBe('/');
    expect(above('/')).toBeUndefined();
    expect(above('C:\\Texter\\a.docx')).toBe('C:\\Texter');
    expect(above('C:\\a.docx')).toBe('C:\\');
    expect(above('C:\\')).toBeUndefined();
  });
  it('understands names from the command line', () => {
    expect(resolveName('b.md', '/home/x', '/texts/a.md')).toBe('/texts/b.md');
    expect(resolveName('../b.md', '/home/x', '/texts/one/a.md')).toBe('/texts/b.md');
    expect(resolveName('~/b.md', '/home/x', '/texts/a.md')).toBe('/home/x/b.md');
    expect(resolveName('b.md', '/home/x')).toBe('/home/x/b.md');
    expect(resolveName('/etc/hosts', '/home/x')).toBe('/etc/hosts');
    expect(resolveName('"med mellanslag.md"', '/home/x')).toBe('/home/x/med mellanslag.md');
    expect(resolveName('med\\ mellanslag\\ \\(2\\).md', '/home/x')).toBe('/home/x/med mellanslag (2).md');
    expect(resolveName('t\\ b.docx', 'C:\\Users\\x', undefined, true)).toBe('C:\\Users\\x\\t\\ b.docx');
    expect(resolveName('b.docx', 'C:\\Users\\x', 'D:\\t\\a.md', true)).toBe('D:\\t\\b.docx');
    expect(resolveName('D:/t/b.docx', 'C:\\Users\\x', undefined, true)).toBe('D:\\t\\b.docx');
  });
});
