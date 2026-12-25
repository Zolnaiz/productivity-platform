/**
 * "Scan the QR" on the 5S areas page: the phone's camera reads an area's label and its page opens. Where the browser
 * cannot read a QR (most on a computer, Safari on an iPhone) or the camera is refused, the code printed under the QR
 * or a part of the area's name is typed instead - that field is always there, so nobody is left without a way in.
 * Only an address of this organization's own areas is followed, never whatever a scanned code happens to say.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import Modal from '../common/Modal';
import { Area, areaInLink, areaName, areasNamed } from './areas';
import { zonePath } from './zoneLink';

/** The part of the browser's own BarcodeDetector used here; TypeScript's DOM types do not have it yet. */
interface CodeReader {
  detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue: string }>>;
}

const openReader = (): CodeReader | null => {
  const Reader = (window as { BarcodeDetector?: new (options: { formats: string[] }) => CodeReader }).BarcodeDetector;
  if (!Reader || !navigator.mediaDevices?.getUserMedia) return null;
  try {
    return new Reader({ formats: ['qr_code'] });
  } catch {
    return null;
  }
};

/** How often the picture is looked at: quick enough to feel instant, seldom enough not to heat the phone. */
const LOOK_EVERY_MS = 250;
/** How many areas are offered for what is typed. */
const OFFERED = 5;

const ScanArea: React.FC<{ areas: Area[]; onClose: () => void }> = ({ areas, onClose }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const video = useRef<HTMLVideoElement>(null);
  const reader = useMemo(openReader, []);
  const [refused, setRefused] = useState(false);
  const [foreign, setForeign] = useState(false);
  const [typed, setTyped] = useState('');
  const offered = areasNamed(typed, areas).slice(0, OFFERED);

  const open = ({ planId, zone }: Area) => navigate(zonePath(planId, zone.id));
  // The camera is opened once; what a code means is asked of the newest areas.
  const read = useRef((text: string): boolean => Boolean(text));
  read.current = (text) => {
    const area = areaInLink(text, areas);
    setForeign(!area);
    if (area) open(area);
    return Boolean(area);
  };

  useEffect(() => {
    if (!reader) return undefined;
    let stream: MediaStream | undefined;
    let timer = 0;
    let closed = false;

    const look = async () => {
      if (closed || !video.current) return;
      // A frame that is not there yet, or cannot be read, is simply looked at again.
      const [code] = await reader.detect(video.current).catch(() => []);
      if (closed || (code && read.current(code.rawValue))) return;
      timer = window.setTimeout(look, LOOK_EVERY_MS);
    };
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: 'environment' } })
      .then(async (opened) => {
        stream = opened;
        if (closed || !video.current) return opened.getTracks().forEach((track) => track.stop());
        video.current.srcObject = opened;
        await video.current.play();
        return look();
      })
      .catch(() => !closed && setRefused(true));

    return () => {
      closed = true;
      window.clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [reader]);

  const watching = reader && !refused;
  return (
    <Modal isOpen onClose={onClose} title={t('areas.scan.title')} size="sm">
      <div className="space-y-4 text-[15px] text-gray-700 dark:text-gray-300">
        {watching && (
          <video ref={video} muted playsInline aria-label={t('areas.scan.camera')} className="aspect-square w-full rounded-lg bg-black object-cover" />
        )}
        <p role="status">{t(foreign ? 'areas.scan.foreign' : watching ? 'areas.scan.point' : refused ? 'areas.scan.refused' : 'areas.scan.noReader')}</p>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (offered[0]) open(offered[0]);
          }}
        >
          <label className="block font-medium text-gray-900 dark:text-white">
            {t('areas.scan.code')}
            <input
              data-autofocus={watching ? undefined : true}
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              autoComplete="off"
              className="mt-1.5 min-h-[44px] w-full rounded-lg border border-gray-300 bg-white px-3 text-base dark:border-gray-600 dark:bg-gray-900 dark:text-white"
            />
          </label>
        </form>
        {typed.trim() && (
          <ul className="space-y-1.5" aria-label={t('areas.scan.found')}>
            {offered.map((area) => (
              <li key={`${area.planId}-${area.zone.id}`}>
                <button
                  type="button"
                  onClick={() => open(area)}
                  className="min-h-[44px] w-full rounded-lg border border-gray-300 px-3 py-2 text-left font-medium text-gray-900 hover:border-blue-500 dark:border-gray-600 dark:text-white"
                >
                  {areaName(area)}
                </button>
              </li>
            ))}
            {!offered.length && <li>{t('areas.scan.none', { text: typed.trim() })}</li>}
          </ul>
        )}
      </div>
    </Modal>
  );
};

export default ScanArea;
