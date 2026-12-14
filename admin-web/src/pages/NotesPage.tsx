/**
 * /notes - personal notes, and pins (PLAN_V2 M3): pinned notes stay at the top, may carry a day to be reminded on
 * (the server sends the reminder that morning), and become one's own task with one click.
 */
import React, { useEffect, useState } from 'react';
import { Pin, Plus, StickyNote } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Button from '../components/common/Button';
import Card from '../components/common/Card';
import ConfirmDialog from '../components/common/ConfirmDialog';
import EmptyState from '../components/common/EmptyState';
import Input from '../components/common/Input';
import Modal from '../components/common/Modal';
import Textarea from '../components/common/Textarea';
import { productivityService } from '../services/productivity.service';
import { Note } from '../types/productivity.types';
import { localDay } from '../utils/localDay';
import { useSaveFailure } from '../hooks/useSaveFailure';

const NotesPage: React.FC = () => {
  const { t } = useTranslation();
  const saveFailed = useSaveFailure();
  const [notes, setNotes] = useState<Note[]>([]);
  const [loadFailed, setLoadFailed] = useState(false);
  /** The note waiting on the person's yes before it is deleted. */
  const [deleting, setDeleting] = useState<Note | null>(null);
  // While a note is on its way: a second press would write it twice.
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState({ title: '', content: '', tag: 'work' });
  const [createOpen, setCreateOpen] = useState(false);

  useEffect(() => {
    productivityService
      .getNotes()
      .then(setNotes)
      .catch(() => setLoadFailed(true));
  }, []);

  const createNote = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving || !draft.title.trim() || !draft.content.trim()) return;
    setSaving(true);
    let note: Awaited<ReturnType<typeof productivityService.createNote>>;
    try {
      note = await productivityService.createNote({
        ...draft,
        createdAt: localDay(),
      });
    } catch (error) {
      saveFailed(error);
      return;
    } finally {
      setSaving(false);
    }
    setNotes((current) => [note, ...current]);
    setDraft({ title: '', content: '', tag: 'work' });
    setCreateOpen(false);
  };

  const change = async (note: Note, update: { pinned?: boolean; remindOn?: string | null }) => {
    try {
      const saved = await productivityService.updateNote(note.id, update);
      setNotes((current) =>
        [...current.map((candidate) => (candidate.id === note.id ? { ...candidate, ...saved } : candidate))].sort(
          (a, b) => Number(!!b.pinned) - Number(!!a.pinned),
        ),
      );
    } catch (error) {
      saveFailed(error);
    }
  };

  const makeTask = async (note: Note) => {
    try {
      const { taskId } = await productivityService.noteToTask(note.id);
      setNotes((current) => current.map((candidate) => (candidate.id === note.id ? { ...candidate, taskId, pinned: false } : candidate)));
    } catch (error) {
      saveFailed(error);
    }
  };

  // Asked in the page's own dialog, like every other delete, not the browser's.
  const deleteNote = async (note: Note) => {
    setDeleting(null);
    try {
      await productivityService.deleteNote(note.id);
    } catch (error) {
      saveFailed(error);
      return;
    }
    setNotes((current) => current.filter((candidate) => candidate.id !== note.id));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-white">{t('notes.title')}</h1>
          <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">
            {t('notes.subtitle')}
          </p>
        </div>
        <Button icon={Plus} type="button" onClick={() => setCreateOpen(true)}>
          {t('notes.newNote')}
        </Button>
      </div>

      <Modal isOpen={createOpen} onClose={() => setCreateOpen(false)} title={t('notes.newNote')}>
        <form onSubmit={createNote} className="space-y-4">
          <Input
            label={t('notes.noteTitle')}
            placeholder={t('notes.noteTitle')}
            value={draft.title}
            onChange={(event) => setDraft((current) => ({ ...current, title: event.target.value }))}
            required
          />
          <Textarea
            label={t('notes.note')}
            placeholder={t('notes.note')}
            rows={4}
            value={draft.content}
            onChange={(event) => setDraft((current) => ({ ...current, content: event.target.value }))}
            required
          />
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="outline" type="button" onClick={() => setCreateOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" loading={saving}>
              {t('notes.addNote')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* A list that failed to load is said so, not shown as an empty one. */}
      {loadFailed && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-300">
          {t('notes.loadFailed')}
        </p>
      )}

      {notes.length ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {notes.map((note) => (
            <Card key={note.id}>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <h2 className="font-semibold text-gray-900 dark:text-white">{note.title}</h2>
                  <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">{note.content}</p>
                </div>
                <span className="w-fit rounded-full bg-blue-50 px-2 py-0.5 text-xs text-blue-700">{note.tag}</span>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
                <button
                  type="button"
                  aria-pressed={!!note.pinned}
                  className={`inline-flex items-center gap-1 rounded px-2 py-1 ${note.pinned ? 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-100' : 'text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800'}`}
                  onClick={() => change(note, { pinned: !note.pinned })}
                >
                  <Pin className="h-3.5 w-3.5" aria-hidden="true" /> {note.pinned ? t('notes.pinned') : t('notes.pin')}
                </button>
                <label className="inline-flex items-center gap-1 text-gray-700 dark:text-gray-300">
                  {t('notes.remindOn')}
                  <input
                    type="date"
                    className="rounded border border-gray-300 px-1 py-0.5 dark:border-gray-600 dark:bg-gray-800"
                    value={note.remindOn ?? ''}
                    onChange={(event) => change(note, { remindOn: event.target.value || null })}
                  />
                </label>
                {note.taskId ? (
                  <span className="text-green-700 dark:text-green-400">{t('notes.isTask')}</span>
                ) : (
                  <button type="button" className="rounded px-2 py-1 text-blue-700 hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-blue-950" onClick={() => makeTask(note)}>
                    {t('notes.makeTask')}
                  </button>
                )}
              </div>
              <div className="mt-3 flex items-center justify-between text-xs text-gray-500">
                <span>{note.createdAt}</span>
                <button
                  type="button"
                  className="rounded px-2 py-1 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950"
                  aria-label={t('notes.deleteNamed', { title: note.title })}
                  onClick={() => setDeleting(note)}
                >
                  {t('notes.delete')}
                </button>
              </div>
            </Card>
          ))}
        </div>
      ) : loadFailed ? null : (
        <EmptyState
          icon={StickyNote}
          title={t('notes.emptyTitle')}
          description={t('notes.emptyDescription')}
        />
      )}

      <ConfirmDialog
        isOpen={Boolean(deleting)}
        title={t('notes.confirmDelete', { title: deleting?.title ?? '' })}
        message={t('notes.deleteMessage')}
        confirmLabel={t('notes.delete')}
        cancelLabel={t('common.cancel')}
        destructive
        onConfirm={() => deleting && deleteNote(deleting)}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
};

export default NotesPage;
