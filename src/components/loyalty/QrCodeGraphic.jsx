import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { QrCode } from 'lucide-react'

export default function QrCodeGraphic({
  value,
  size = 196,
  alt = 'QR code',
  className = '',
}) {
  const [generated, setGenerated] = useState({ forValue: '', url: '' })
  const [errorValue, setErrorValue] = useState('')

  useEffect(() => {
    if (!value) {
      return undefined
    }

    let cancelled = false

    QRCode.toDataURL(value, {
      width: size * 2,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#11121B',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (!cancelled) {
          setErrorValue('')
          setGenerated({ forValue: value, url })
        }
      })
      .catch(() => {
        if (!cancelled) {
          setErrorValue(value)
        }
      })

    return () => {
      cancelled = true
    }
  }, [value, size])

  const imageUrl =
    value && generated.forValue === value ? generated.url : ''
  const hasError = Boolean(value) && errorValue === value

  return (
    <div
      className={`inline-flex items-center justify-center rounded-2xl border border-[#D4AF37]/40 bg-white p-3 shadow-2xs ${className}`}
      style={{ width: size + 24, height: size + 24 }}
    >
      {imageUrl ? (
        <img
          src={imageUrl}
          alt={alt}
          width={size}
          height={size}
          className="h-full w-full rounded-lg object-contain"
        />
      ) : (
        <div className="flex flex-col items-center justify-center gap-2 text-center text-xs text-[#777777]">
          <QrCode className="h-8 w-8 text-[#11121B]/40" aria-hidden="true" />
          <span>{hasError ? 'Unable to render QR' : 'Generating QR...'}</span>
        </div>
      )}
    </div>
  )
}
