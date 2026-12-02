/**
 * A person's work profile (PLAN_V2 M4, M12), under their card. A manager (people:update) sets the badge number,
 * the hours a week they can give (the workload is measured against it) and their skills, 1-5 each; the person sets
 * their own birth year and whether their age may show. The server checks the same split (people.service.ts).
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiErrorMessage } from '../../i18n/apiError';
import { orgService, PersonCard, ProfileChange } from '../../services/org.service';
import { requestsService } from '../../services/requests.service';
import Button from '../common/Button';
import Input from '../common/Input';

interface ProfileEditorProps {
  card: PersonCard;
  canManage: boolean;
  isSelf: boolean;
  onSaved: (card: PersonCard) => void;
}

const ProfileEditor = ({ card, canManage, isSelf, onSaved }: ProfileEditorProps) => {
  const { t } = useTranslation();
  const [employeeNumber, setEmployeeNumber] = useState(card.employeeNumber ?? '');
  const [capacity, setCapacity] = useState(String(card.workload?.capacity ?? 40));
  const [qLevel, setQLevel] = useState(card.qLevel ? String(card.qLevel) : '');
  const [hiredOn, setHiredOn] = useState('');
  const [skills, setSkills] = useState(card.skills.map((skill) => ({ ...skill })));
  const [birthYear, setBirthYear] = useState(card.own?.birthYear ? String(card.own.birthYear) : '');
  const [showAge, setShowAge] = useState(card.own?.showAge ?? false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  // A person cannot set their own skills; they ask, and their manager decides (M1 approval matrix).
  const [asked, setAsked] = useState({ name: '', level: 3 });

  const askSkill = async () => {
    if (!asked.name.trim()) return;
    setBusy(true);
    setMessage(null);
    try {
      await requestsService.askSkill({ name: asked.name.trim(), level: asked.level });
      setAsked({ name: '', level: 3 });
      setMessage({ ok: true, text: t('people.profile.skillAsked') });
    } catch (askError) {
      setMessage({ ok: false, text: apiErrorMessage(askError, t) });
    } finally {
      setBusy(false);
    }
  };

  if (!canManage && !isSelf) return null;

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    const change: ProfileChange = {};
    if (canManage) {
      change.employeeNumber = employeeNumber.trim() || null;
      change.weeklyCapacityHours = capacity === '' ? null : Number(capacity);
      change.skills = skills.filter((skill) => skill.name.trim());
      change.qLevel = qLevel ? Number(qLevel) : null;
      if (hiredOn) change.hiredOn = hiredOn;
    }
    if (isSelf) {
      change.birthYear = birthYear ? Number(birthYear) : null;
      change.showAge = showAge;
    }
    setBusy(true);
    setMessage(null);
    try {
      onSaved(await orgService.updateProfile(card.userId, change));
      setMessage({ ok: true, text: t('people.profile.saved') });
    } catch (saveError) {
      setMessage({ ok: false, text: apiErrorMessage(saveError, t) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} className="space-y-3 border-t border-gray-200 pt-4 dark:border-gray-700" aria-label={t('people.profile.title')}>
      <h3 className="text-sm font-semibold text-gray-900 dark:text-white">{t('people.profile.title')}</h3>
      {canManage && (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label={t('people.profile.employeeNumber')} value={employeeNumber} maxLength={40} onChange={(e) => setEmployeeNumber(e.target.value)} />
            <Input
              label={t('people.profile.capacity')}
              type="number"
              min={0}
              max={80}
              value={capacity}
              onChange={(e) => setCapacity(e.target.value)}
            />
          </div>
          <p className="text-xs text-gray-500">{t('people.profile.capacityHint')}</p>
          <Input label={t('people.profile.hiredOn')} type="date" value={hiredOn} onChange={(e) => setHiredOn(e.target.value)} />
          <label className="block text-sm text-gray-700 dark:text-gray-300">
            {t('people.profile.qLevel')}
            <select className="mt-1 block rounded-md border border-gray-300 px-2 py-1.5 dark:border-gray-600 dark:bg-gray-800" value={qLevel} onChange={(e) => setQLevel(e.target.value)}>
              <option value="">{t('people.profile.qLevelNone')}</option>
              {[1, 2, 3, 4, 5].map((level) => <option key={level} value={level}>Q{level}</option>)}
            </select>
          </label>
          <fieldset className="space-y-2">
            <legend className="text-sm text-gray-700 dark:text-gray-300">{t('people.skills')}</legend>
            {skills.map((skill, index) => (
              <div key={index} className="flex items-center gap-2">
                <input
                  className="min-w-0 flex-1 rounded-md border border-gray-300 px-2 py-1 text-sm dark:border-gray-600 dark:bg-gray-800"
                  value={skill.name}
                  maxLength={60}
                  aria-label={t('people.profile.skillName')}
                  onChange={(e) => setSkills(skills.map((s, i) => (i === index ? { ...s, name: e.target.value } : s)))}
                />
                <select
                  className="rounded-md border border-gray-300 px-1 py-1 text-sm dark:border-gray-600 dark:bg-gray-800"
                  value={skill.level}
                  aria-label={t('people.profile.skillLevel')}
                  onChange={(e) => setSkills(skills.map((s, i) => (i === index ? { ...s, level: Number(e.target.value) } : s)))}
                >
                  {[1, 2, 3, 4, 5].map((level) => (
                    <option key={level} value={level}>{t(`people.skillLevels.${level}`)}</option>
                  ))}
                </select>
                <button type="button" className="text-xs text-gray-500 hover:text-red-700" aria-label={t('people.profile.removeSkill', { name: skill.name })} onClick={() => setSkills(skills.filter((_, i) => i !== index))}>
                  ✕
                </button>
              </div>
            ))}
            {skills.length < 12 && (
              <button type="button" className="text-xs font-medium text-blue-700 hover:underline dark:text-blue-300" onClick={() => setSkills([...skills, { name: '', level: 3 }])}>
                + {t('people.profile.addSkill')}
              </button>
            )}
          </fieldset>
        </>
      )}
      {isSelf && !canManage && (
        <fieldset className="space-y-2">
          <legend className="text-sm text-gray-700 dark:text-gray-300">{t('people.profile.askSkill')}</legend>
          <div className="flex items-center gap-2">
            <input
              className="min-w-0 flex-1 rounded-md border border-gray-300 px-2 py-1 text-sm dark:border-gray-600 dark:bg-gray-800"
              value={asked.name}
              maxLength={60}
              aria-label={t('people.profile.skillName')}
              onChange={(e) => setAsked({ ...asked, name: e.target.value })}
            />
            <select
              className="rounded-md border border-gray-300 px-1 py-1 text-sm dark:border-gray-600 dark:bg-gray-800"
              value={asked.level}
              aria-label={t('people.profile.skillLevel')}
              onChange={(e) => setAsked({ ...asked, level: Number(e.target.value) })}
            >
              {[1, 2, 3, 4, 5].map((level) => (
                <option key={level} value={level}>{t(`people.skillLevels.${level}`)}</option>
              ))}
            </select>
            <Button type="button" size="sm" variant="outline" disabled={busy || !asked.name.trim()} onClick={askSkill}>
              {t('people.profile.ask')}
            </Button>
          </div>
        </fieldset>
      )}
      {isSelf && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label={t('people.profile.birthYear')} type="number" value={birthYear} onChange={(e) => setBirthYear(e.target.value)} />
          <label className="flex items-center gap-2 pt-6 text-sm text-gray-700 dark:text-gray-300">
            <input type="checkbox" checked={showAge} onChange={(e) => setShowAge(e.target.checked)} />
            {t('people.profile.showAge')}
          </label>
        </div>
      )}
      <div className="flex items-center gap-3">
        <Button type="submit" size="sm" disabled={busy}>{t('common.save')}</Button>
        {message && (
          <span role={message.ok ? 'status' : 'alert'} className={`text-sm ${message.ok ? 'text-green-700 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
            {message.text}
          </span>
        )}
      </div>
    </form>
  );
};

export default ProfileEditor;
