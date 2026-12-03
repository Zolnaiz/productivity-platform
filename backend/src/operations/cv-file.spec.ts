// A person's CV file (cv-file.ts): who may do what with it, which files it may be, and that only one is kept.
import { cvFileAccess, cvFilesToDrop, isCvType } from './cv-file';

describe('CV file', () => {
  it('belongs to its owner; somebody who manages people may only open it; anybody else sees nothing', () => {
    expect(cvFileAccess('u1', 'u1', false)).toBe('own');
    expect(cvFileAccess('u1', 'u1', true)).toBe('own');
    expect(cvFileAccess('m1', 'u1', true)).toBe('read');
    expect(cvFileAccess('e2', 'u1', false)).toBeNull();
    expect(cvFileAccess(undefined, 'u1', false)).toBeNull();
  });

  it('is a PDF or a Word document only', () => {
    expect(isCvType('application/pdf')).toBe(true);
    expect(isCvType('application/vnd.openxmlformats-officedocument.wordprocessingml.document')).toBe(true);
    expect(isCvType('image/jpeg')).toBe(false);
    expect(isCvType('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')).toBe(false);
  });

  it('keeps the newest file and drops the rest', () => {
    const files = [
      { id: 'old', createdAt: '2026-11-01T00:00:00Z' },
      { id: 'new', createdAt: '2026-12-01T00:00:00Z' },
      { id: 'mid', createdAt: new Date('2026-11-15T00:00:00Z') },
    ];
    expect(cvFilesToDrop(files).map((file) => file.id)).toEqual(['mid', 'old']);
    expect(cvFilesToDrop([files[0]])).toEqual([]);
  });
});
