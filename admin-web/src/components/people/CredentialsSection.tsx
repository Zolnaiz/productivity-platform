/**
 * A person's certificates and CV in their card on the organisation page (PLAN_V2 M4; server rules in
 * backend operations/credentials.ts).
 *
 *  - Certificates show to everybody who sees the card, each with whether it still holds: ended (red), ending within
 *    30 days (amber), valid, or without an end. A manager of people (`canManage`) adds and removes them.
 *  - The CV (summary, education, work so far) comes with the card only for the person and their managers; the person
 *    (`isSelf`) writes it, and may add it as a PDF or Word file too (CvFile.tsx, kept privately by the server).
 *
 * Every change is sent whole through orgService.updateProfile and the page reloads the card (`onSaved`).
 */
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import Button from '../common/Button';
import Input from '../common/Input';
import CvFile from './CvFile';
import { apiErrorMessage } from '../../i18n/apiError';
import { Certificate, CertificateRow, Cv, orgService, PersonCard } from '../../services/org.service';

interface CredentialsSectionProps {
  card: PersonCard;
  canManage: boolean;
  isSelf: boolean;
  onSaved: () => void;
}

const tone: Record<CertificateRow['status'], string> = {
  expired: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200',
  expiring: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200',
  valid: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-200',
  permanent: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300',
};

const emptyCertificate: Certificate = { name: '', issuer: '', issuedOn: null, expiresOn: null };
const plain = ({ name, issuer, issuedOn, expiresOn }: Certificate): Certificate => ({ name, issuer, issuedOn, expiresOn });

const CredentialsSection: React.FC<CredentialsSectionProps> = ({ card, canManage, isSelf, onSaved }) => {
  const { t } = useTranslation();
  const certificates = card.certificates ?? [];
  const [adding, setAdding] = useState<Certificate | null>(null);
  const [cvDraft, setCvDraft] = useState<Cv | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async (change: Parameters<typeof orgService.updateProfile>[1]) => {
    setBusy(true);
    setError(null);
    try {
      await orgService.updateProfile(card.userId, change);
      onSaved();
      return true;
    } catch (failure) {
      setError(apiErrorMessage(failure, t));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const addCertificate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!adding?.name.trim()) return;
    if (await save({ certificates: [...certificates.map(plain), { ...adding, issuedOn: adding.issuedOn || null, expiresOn: adding.expiresOn || null }] })) setAdding(null);
  };

  const removeCertificate = (index: number) => save({ certificates: certificates.filter((_, at) => at !== index).map(plain) });

  const saveCv = async (event: React.FormEvent) => {
    event.preventDefault();
    if (cvDraft && (await save({ cv: cvDraft }))) setCvDraft(null);
  };

  const cv = card.cv;

  return (
    <section className="space-y-3 border-t border-gray-100 pt-3 dark:border-gray-800" aria-label={t('org.credentials.title')}>
      {error && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-300">
          {error}
        </p>
      )}

      <div>
        <h3 className="text-sm font-semibold text-gray-900 dark:text-white">{t('org.credentials.certificates')}</h3>
        {certificates.length === 0 && <p className="text-sm text-gray-500">{t('org.credentials.noCertificates')}</p>}
        <ul className="mt-1 space-y-1">
          {certificates.map((certificate, index) => (
            <li key={`${certificate.name}-${index}`} data-testid="certificate" className="flex items-center justify-between gap-2 text-sm">
              <span className="min-w-0">
                <span className="font-medium">{certificate.name}</span>
                {certificate.issuer && <span className="text-gray-500"> · {certificate.issuer}</span>}
                <span className={`ml-2 rounded px-1.5 py-0.5 text-xs ${tone[certificate.status]}`}>
                  {t(`org.credentials.status.${certificate.status}`, { date: certificate.expiresOn ?? '' })}
                </span>
              </span>
              {canManage && (
                <button
                  type="button"
                  className="text-xs text-gray-500 hover:text-red-700 hover:underline"
                  aria-label={t('org.credentials.removeFor', { name: certificate.name })}
                  disabled={busy}
                  onClick={() => removeCertificate(index)}
                >
                  {t('org.credentials.remove')}
                </button>
              )}
            </li>
          ))}
        </ul>
        {canManage && !adding && (
          <Button type="button" size="sm" variant="outline" className="mt-2" onClick={() => setAdding(emptyCertificate)}>
            {t('org.credentials.add')}
          </Button>
        )}
        {canManage && adding && (
          <form onSubmit={addCertificate} className="mt-2 grid gap-2 sm:grid-cols-2">
            <Input label={t('org.credentials.name')} value={adding.name} onChange={(event) => setAdding({ ...adding, name: event.target.value })} required />
            <Input label={t('org.credentials.issuer')} value={adding.issuer} onChange={(event) => setAdding({ ...adding, issuer: event.target.value })} />
            <Input label={t('org.credentials.issuedOn')} type="date" value={adding.issuedOn ?? ''} onChange={(event) => setAdding({ ...adding, issuedOn: event.target.value })} />
            <Input label={t('org.credentials.expiresOn')} type="date" value={adding.expiresOn ?? ''} onChange={(event) => setAdding({ ...adding, expiresOn: event.target.value })} />
            <div className="flex gap-2 sm:col-span-2">
              <Button type="submit" size="sm" disabled={busy || !adding.name.trim()}>
                {t('org.credentials.save')}
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={() => setAdding(null)}>
                {t('common.cancel')}
              </Button>
            </div>
          </form>
        )}
      </div>

      {cv && !cvDraft && (
        <div>
          <h3 className="text-sm font-semibold text-gray-900 dark:text-white">{t('org.credentials.cv')}</h3>
          {cv.summary && <p className="whitespace-pre-line text-sm text-gray-700 dark:text-gray-300">{cv.summary}</p>}
          {cv.experience.length > 0 && (
            <ul className="mt-1 text-sm" aria-label={t('org.credentials.experience')}>
              {cv.experience.map((row, index) => (
                <li key={index}>
                  <span className="font-medium">{row.role || '-'}</span>, {row.employer}{' '}
                  <span className="text-gray-500">
                    ({row.from ?? '?'} – {row.to ?? t('org.credentials.now')})
                  </span>
                </li>
              ))}
            </ul>
          )}
          {cv.education.length > 0 && (
            <ul className="mt-1 text-sm" aria-label={t('org.credentials.education')}>
              {cv.education.map((row, index) => (
                <li key={index}>
                  {row.degree ? `${row.degree}, ` : ''}
                  {row.school}
                  {row.year ? ` (${row.year})` : ''}
                </li>
              ))}
            </ul>
          )}
          {!cv.summary && !cv.experience.length && !cv.education.length && <p className="text-sm text-gray-500">{t('org.credentials.noCv')}</p>}
          {isSelf && (
            <Button type="button" size="sm" variant="outline" className="mt-2" onClick={() => setCvDraft(structuredClone(cv))}>
              {t('org.credentials.editCv')}
            </Button>
          )}
          <CvFile userId={card.userId} />
        </div>
      )}

      {isSelf && cvDraft && (
        <form onSubmit={saveCv} className="space-y-2">
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
            {t('org.credentials.summary')}
            <textarea
              className="mt-1 w-full rounded border border-gray-300 p-2 text-sm dark:border-gray-700 dark:bg-gray-900"
              rows={3}
              value={cvDraft.summary}
              onChange={(event) => setCvDraft({ ...cvDraft, summary: event.target.value })}
            />
          </label>
          <fieldset className="space-y-1">
            <legend className="text-sm font-medium">{t('org.credentials.experience')}</legend>
            {cvDraft.experience.map((row, index) => (
              <div key={index} className="grid grid-cols-2 gap-1 sm:grid-cols-5">
                {(['employer', 'role', 'from', 'to'] as const).map((field) => (
                  <input
                    key={field}
                    aria-label={`${t(`org.credentials.${field}`)} ${index + 1}`}
                    placeholder={field === 'from' || field === 'to' ? 'YYYY-MM' : t(`org.credentials.${field}`)}
                    className="rounded border border-gray-300 px-2 py-1 text-sm dark:border-gray-700 dark:bg-gray-900"
                    value={row[field] ?? ''}
                    onChange={(event) =>
                      setCvDraft({ ...cvDraft, experience: cvDraft.experience.map((item, at) => (at === index ? { ...item, [field]: event.target.value || null } : item)) })
                    }
                  />
                ))}
                <button type="button" className="text-xs text-gray-500 hover:underline" onClick={() => setCvDraft({ ...cvDraft, experience: cvDraft.experience.filter((_, at) => at !== index) })}>
                  {t('org.credentials.remove')}
                </button>
              </div>
            ))}
            <button type="button" className="text-sm text-blue-700 hover:underline dark:text-blue-300" onClick={() => setCvDraft({ ...cvDraft, experience: [...cvDraft.experience, { employer: '', role: '', from: null, to: null }] })}>
              {t('org.credentials.addJob')}
            </button>
          </fieldset>
          <fieldset className="space-y-1">
            <legend className="text-sm font-medium">{t('org.credentials.education')}</legend>
            {cvDraft.education.map((row, index) => (
              <div key={index} className="grid grid-cols-2 gap-1 sm:grid-cols-4">
                {(['school', 'degree', 'year'] as const).map((field) => (
                  <input
                    key={field}
                    aria-label={`${t(`org.credentials.${field}`)} ${index + 1}`}
                    placeholder={t(`org.credentials.${field}`)}
                    className="rounded border border-gray-300 px-2 py-1 text-sm dark:border-gray-700 dark:bg-gray-900"
                    value={row[field] ?? ''}
                    onChange={(event) =>
                      setCvDraft({
                        ...cvDraft,
                        education: cvDraft.education.map((item, at) =>
                          at === index ? { ...item, [field]: field === 'year' ? (event.target.value ? Number(event.target.value) : null) : event.target.value } : item,
                        ),
                      })
                    }
                  />
                ))}
                <button type="button" className="text-xs text-gray-500 hover:underline" onClick={() => setCvDraft({ ...cvDraft, education: cvDraft.education.filter((_, at) => at !== index) })}>
                  {t('org.credentials.remove')}
                </button>
              </div>
            ))}
            <button type="button" className="text-sm text-blue-700 hover:underline dark:text-blue-300" onClick={() => setCvDraft({ ...cvDraft, education: [...cvDraft.education, { school: '', degree: '', year: null }] })}>
              {t('org.credentials.addSchool')}
            </button>
          </fieldset>
          <div className="flex gap-2">
            <Button type="submit" size="sm" disabled={busy}>
              {t('org.credentials.saveCv')}
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => setCvDraft(null)}>
              {t('common.cancel')}
            </Button>
          </div>
        </form>
      )}
    </section>
  );
};

export default CredentialsSection;
