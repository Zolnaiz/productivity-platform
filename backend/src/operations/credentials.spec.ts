/** Unit tests for credentials.ts: certificates with an end date, and the CV a person writes. */
import { certificateStatus, certificatesToRemind, certificatesWithStatus, cleanCertificates, cleanCv } from './credentials';

const today = '2026-12-02';

describe('certificates', () => {
  it('cleans what was typed and refuses the whole list when one row is wrong', () => {
    expect(cleanCertificates([{ name: ' Welding L2 ', issuer: 'MNS', issuedOn: '2025-01-10', expiresOn: '2027-01-10' }])).toEqual([
      { name: 'Welding L2', issuer: 'MNS', issuedOn: '2025-01-10', expiresOn: '2027-01-10' },
    ]);
    expect(cleanCertificates([{ name: 'First aid', expiresOn: '' }])).toEqual([{ name: 'First aid', issuer: '', issuedOn: null, expiresOn: null }]);
    expect(cleanCertificates([{ name: 'x' }])).toBeNull();
    expect(cleanCertificates([{ name: 'Crane', expiresOn: '10/01/2027' }])).toBeNull();
    expect(cleanCertificates([{ name: 'Crane', issuedOn: '2026-05-01', expiresOn: '2026-04-01' }])).toBeNull();
    expect(cleanCertificates('Crane')).toBeNull();
  });

  it('says whether each still holds, soonest end first, and which to remind about', () => {
    expect(certificateStatus({ expiresOn: null }, today)).toBe('permanent');
    expect(certificateStatus({ expiresOn: '2026-12-01' }, today)).toBe('expired');
    expect(certificateStatus({ expiresOn: '2027-01-01' }, today)).toBe('expiring');
    expect(certificateStatus({ expiresOn: '2027-01-02' }, today)).toBe('valid');
    const rows = [
      { name: 'Lasting', issuer: '', issuedOn: null, expiresOn: null },
      { name: 'Later', issuer: '', issuedOn: null, expiresOn: '2028-01-01' },
      { name: 'Soon', issuer: '', issuedOn: null, expiresOn: '2026-12-20' },
      { name: 'Gone', issuer: '', issuedOn: null, expiresOn: '2026-11-01' },
    ];
    expect(certificatesWithStatus(rows, today).map((row) => [row.name, row.status])).toEqual([
      ['Gone', 'expired'],
      ['Soon', 'expiring'],
      ['Later', 'valid'],
      ['Lasting', 'permanent'],
    ]);
    expect(certificatesToRemind(rows, today).map((row) => row.name)).toEqual(['Soon']);
  });
});

describe('CV', () => {
  it('keeps the rows with a name, the latest job first, and drops impossible months', () => {
    const cv = cleanCv({
      summary: '  Ten years on the shop floor. ',
      education: [{ school: 'MUST', degree: 'BSc Mechanical', year: '2014' }, { school: '' }],
      experience: [
        { employer: 'Old Co', role: 'Fitter', from: '2014-09', to: '2019-08' },
        { employer: 'Now Co', role: 'Foreman', from: '2019-09' },
        { employer: 'Backwards', from: '2020-05', to: '2020-01' },
        { employer: 'Odd', from: '2020-13' },
      ],
    });
    expect(cv?.summary).toBe('Ten years on the shop floor.');
    expect(cv?.education).toEqual([{ school: 'MUST', degree: 'BSc Mechanical', year: 2014 }]);
    expect(cv?.experience.map((row) => [row.employer, row.from, row.to])).toEqual([
      ['Now Co', '2019-09', null],
      ['Odd', null, null],
      ['Old Co', '2014-09', '2019-08'],
    ]);
    expect(cleanCv('a CV')).toBeNull();
  });
});
