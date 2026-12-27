/**
 * «Саад» on the wall screen: what stands in the way by kind, where, and one more recorded as it is said
 * (services/blockers.service.ts). A place is pressed when what stood there is gone.
 */
import React, { useState } from 'react';
import { Check, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { apiErrorMessage } from '../../i18n/apiError';
import { BLOCKER_KINDS, Blocker, BlockerKind, blockersService } from '../../services/blockers.service';
import { blockersByKind } from './wall';
import { wallButton, wallField, wallPanel } from './wallStyles';

interface WallBlockersProps {
  /** Null until they are read. */
  blockers: Blocker[] | null;
  departmentId: string;
  /** Names worth offering while a place is typed: the areas. */
  places: string[];
  onChange: (blockers: Blocker[]) => void;
}

const WallBlockers: React.FC<WallBlockersProps> = ({ blockers, departmentId, places, onChange }) => {
  const { t } = useTranslation();
  const [adding, setAdding] = useState(false);
  const [kind, setKind] = useState<BlockerKind>('material');
  const [place, setPlace] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const groups = blockersByKind(blockers ?? [], departmentId);

  const run = async (request: () => Promise<Blocker[]>, after?: () => void) => {
    setBusy(true);
    setProblem(null);
    try {
      onChange(await request());
      after?.();
    } catch (failure) {
      setProblem(apiErrorMessage(failure, t));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="wall-blockers" className={`${wallPanel} flex min-w-0 flex-[1_1_0] flex-col xl:max-w-[17em]`} data-testid="wall-blockers">
      <h2 id="wall-blockers" className="mb-3 text-[1.42em] font-bold">
        {t('wall.blockers')}
      </h2>
      {blockers && groups.length === 0 && <p className="mb-4 text-[1.17em] text-gray-300">{t('wall.noBlockers')}</p>}
      <ul className="mb-4">
        {groups.map((group) => (
          <li key={group.kind} className="border-t border-gray-700 py-3">
            <p className="flex justify-between gap-3 text-[1.17em] font-semibold">
              <span>{t(`wall.kind.${group.kind}`)}</span>
              <span className="tabular-nums">{group.blockers.length}</span>
            </p>
            <ul className="mt-1 flex flex-wrap gap-2">
              {group.blockers.map((blocker) => (
                <li key={blocker.id}>
                  <button
                    type="button"
                    disabled={busy}
                    aria-label={t('wall.clear', { place: blocker.place })}
                    title={t('wall.clear', { place: blocker.place })}
                    onClick={() => void run(() => blockersService.clear(blocker.id))}
                    className="inline-flex min-h-[2em] items-center gap-[0.4em] rounded-lg bg-gray-700 px-[0.6em] text-left text-gray-100 hover:bg-gray-600 focus:outline-none focus-visible:ring-4 focus-visible:ring-blue-300"
                  >
                    {blocker.place}
                    <Check aria-hidden="true" className="h-[0.9em] w-[0.9em] shrink-0 text-green-300" />
                  </button>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>

      {problem && (
        <p role="alert" className="mb-3 text-red-300">
          {problem}
        </p>
      )}
      {adding ? (
        <form
          className="mt-auto space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            void run(
              () => blockersService.add({ kind, place: place.trim(), ...(departmentId ? { departmentId } : {}) }),
              () => {
                setPlace('');
                setAdding(false);
              },
            );
          }}
        >
          <select autoFocus aria-label={t('wall.whatKind')} value={kind} onChange={(event) => setKind(event.target.value as BlockerKind)} className={`${wallField} w-full`}>
            {BLOCKER_KINDS.map((value) => (
              <option key={value} value={value}>
                {t(`wall.kind.${value}`)}
              </option>
            ))}
          </select>
          <input required maxLength={120} list="wall-places" aria-label={t('wall.where')} placeholder={t('wall.where')} value={place} onChange={(event) => setPlace(event.target.value)} className={`${wallField} w-full placeholder:text-gray-400`} />
          <datalist id="wall-places">
            {places.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
          <div className="flex flex-wrap gap-2.5">
            <button type="submit" disabled={busy || !place.trim()} className={wallButton('solid')}>
              {t('common.save')}
            </button>
            <button type="button" onClick={() => setAdding(false)} className={wallButton()}>
              {t('common.cancel')}
            </button>
          </div>
        </form>
      ) : (
        <button type="button" onClick={() => setAdding(true)} className={`${wallButton()} mt-auto w-full`}>
          <Plus aria-hidden="true" className="h-[1.1em] w-[1.1em]" />
          {t('wall.addBlocker')}
        </button>
      )}
    </section>
  );
};

export default WallBlockers;
