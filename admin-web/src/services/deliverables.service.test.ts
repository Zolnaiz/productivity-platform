/**
 * Unit test for deliverables.service.ts: the server routes for a task's documents and their review, and the demo
 * workspace's versions and review steps kept in this browser.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  demo: false,
  get: vi.fn(),
  post: vi.fn(),
  delete: vi.fn(),
  list: vi.fn(),
  upload: vi.fn(),
  remove: vi.fn(),
  loadFile: vi.fn(),
  releaseFile: vi.fn(),
}));

vi.mock('./api', () => ({
  api: { get: mocks.get, post: mocks.post, delete: mocks.delete },
  isDemoMode: () => mocks.demo,
  unwrapApiResponse: (body: { data?: unknown }) => (body && typeof body === 'object' && 'data' in body ? body.data : body),
}));
vi.mock('./attachment.service', () => ({
  attachmentService: {
    list: mocks.list,
    upload: mocks.upload,
    remove: mocks.remove,
    loadFile: mocks.loadFile,
    releaseFile: mocks.releaseFile,
  },
}));

const load = async () => (await import('./deliverables.service')).deliverablesService;

const file = (id: string, createdAt: string) => ({ id, fileName: `${id}.pdf`, createdAt });

describe('deliverablesService', () => {
  beforeEach(() => {
    vi.resetModules();
    Object.values(mocks).forEach((mock) => typeof mock === 'function' && mock.mockReset());
    localStorage.clear();
    mocks.demo = false;
    mocks.list.mockResolvedValue([]);
  });

  it('takes each step to its server route, sending the file as a form', async () => {
    const service = await load();
    mocks.get.mockResolvedValue({ data: { data: 'listed' } });
    mocks.post.mockResolvedValue({ data: 'posted' });
    mocks.delete.mockResolvedValue({ data: 'removed' });

    await expect(service.list('t1')).resolves.toBe('listed');
    expect(mocks.get).toHaveBeenLastCalledWith('/tasks/t1/deliverables');

    await service.upload('t1', new File(['x'], 'drawing.pdf'));
    const [path, form] = mocks.post.mock.calls.at(-1)!;
    expect(path).toBe('/tasks/t1/deliverables');
    expect((form as FormData).get('file')).toBeInstanceOf(File);

    await expect(service.remove('t1', 'f1')).resolves.toBe('removed');
    expect(mocks.delete).toHaveBeenLastCalledWith('/tasks/t1/deliverables/f1');
    await service.submit('t1');
    expect(mocks.post).toHaveBeenLastCalledWith('/tasks/t1/deliverables/submit');
    await service.approve('t1');
    expect(mocks.post).toHaveBeenLastCalledWith('/tasks/t1/deliverables/approve');
    await service.returnForChanges('t1', 'Sign page 2');
    expect(mocks.post).toHaveBeenLastCalledWith('/tasks/t1/deliverables/return', { note: 'Sign page 2' });
  });

  describe('in the demo workspace', () => {
    beforeEach(() => {
      mocks.demo = true;
    });

    it('numbers the files as versions, oldest first, and lists the newest on top', async () => {
      mocks.list.mockResolvedValue([file('second', '2026-12-02'), file('first', '2026-12-01'), file('third', '2026-12-03')]);

      const view = await (await load()).list('t1');

      expect(view.review.status).toBe('none');
      expect(view.files.map((item) => [item.id, item.version])).toEqual([
        ['third', 3],
        ['second', 2],
        ['first', 1],
      ]);
      expect(mocks.list).toHaveBeenCalledWith('work_task', 't1');
    });

    it('keeps the uploads and removals with the task’s attachments', async () => {
      const service = await load();
      const drawing = new File(['x'], 'drawing.pdf');

      await service.upload('t1', drawing);
      expect(mocks.upload).toHaveBeenCalledWith(drawing, { ownerType: 'work_task', ownerId: 't1', kind: 'deliverable' });

      await service.remove('t1', 'f1');
      expect(mocks.remove).toHaveBeenCalledWith('f1');
      expect(mocks.post).not.toHaveBeenCalled();
    });

    it('walks the review: sent, returned with a note, sent again, approved with the note cleared', async () => {
      const service = await load();

      expect((await service.submit('t1')).review).toMatchObject({ status: 'submitted', submittedAt: expect.any(String) });
      expect((await service.returnForChanges('t1', 'Sign page 2')).review).toMatchObject({ status: 'returned', note: 'Sign page 2' });
      await service.submit('t1');
      expect((await service.approve('t1')).review).toMatchObject({ status: 'approved', note: null, reviewedAt: expect.any(String) });
      // Each task's review is its own.
      expect((await service.list('t2')).review.status).toBe('none');
    });
  });

  it('downloads a file under its own name and lets go of the copy afterwards', async () => {
    vi.useFakeTimers();
    mocks.loadFile.mockResolvedValue('blob:drawing');
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    await (await load()).download(file('f1', '2026-12-01') as never);

    expect(click).toHaveBeenCalled();
    expect(document.querySelector('a[download]')).toBeNull();
    vi.advanceTimersByTime(1000);
    expect(mocks.releaseFile).toHaveBeenCalledWith('blob:drawing');
    click.mockRestore();
    vi.useRealTimers();
  });

  it('does nothing when the file cannot be loaded', async () => {
    mocks.loadFile.mockResolvedValue(null);
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click');

    await (await load()).download(file('f1', '2026-12-01') as never);

    expect(click).not.toHaveBeenCalled();
    click.mockRestore();
  });
});
