import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

// Renders an offline-capable scannable QR code data URL via the qrcode package.
export default function QrCodeSvg({ value, size = 164, alt = 'Resident QR code' }) {
  const [src, setSrc] = useState('');

  useEffect(() => {
    let cancelled = false;
    if (!value) {
      setSrc('');
      return undefined;
    }
    QRCode.toDataURL(value, {
      width: size,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#0b4f4a', light: '#ffffff' },
    })
      .then((url) => { if (!cancelled) setSrc(url); })
      .catch(() => { if (!cancelled) setSrc(''); });
    return () => { cancelled = true; };
  }, [value, size]);

  if (!src) return null;
  return (
    <img
      src={src}
      alt={alt}
      width={size}
      height={size}
      style={{ display: 'block', borderRadius: '10px', background: '#fff', padding: '6px', border: '1px solid var(--line)' }}
    />
  );
}
