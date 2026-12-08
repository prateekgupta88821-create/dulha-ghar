import { useCallback, useEffect, useRef, useState } from 'react'
import jsQR from 'jsqr'
import { Camera, CameraOff, QrCode, Upload } from 'lucide-react'
import Modal from '../common/Modal'
import ErrorMessage from '../common/ErrorMessage'

export default function QrScannerModal({
  isOpen,
  title = 'Scan QR Code',
  subtitle = 'Point camera at QR code, upload an image, or enter the code manually',
  placeholder = 'Paste or scan QR code reference...',
  submitLabel = 'Verify Code',
  onScan,
  onClose,
}) {
  const videoRef = useRef(null)
  const canvasRef = useRef(null)
  const streamRef = useRef(null)
  const rafRef = useRef(null)

  const [cameraActive, setCameraActive] = useState(false)
  const [scanError, setScanError] = useState('')
  const [manualValue, setManualValue] = useState('')
  const [isProcessing, setIsProcessing] = useState(false)

  const releaseMediaStream = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop()
      }
      streamRef.current = null
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null
    }
  }, [])

  const stopCamera = useCallback(() => {
    releaseMediaStream()
    setCameraActive(false)
  }, [releaseMediaStream])

  useEffect(() => {
    if (!isOpen) {
      releaseMediaStream()
    }
    return () => {
      releaseMediaStream()
    }
  }, [isOpen, releaseMediaStream])

  const showCamera = isOpen && cameraActive

  const submitScannedValue = useCallback(
    async (value) => {
      const cleaned = String(value || '').trim()
      if (!cleaned || isProcessing) {
        return
      }
      setIsProcessing(true)
      setScanError('')
      stopCamera()

      try {
        await onScan(cleaned)
        setManualValue('')
      } catch (err) {
        setScanError(
          err?.message || 'Unable to verify this QR code. Please try again.'
        )
      } finally {
        setIsProcessing(false)
      }
    },
    [isProcessing, onScan, stopCamera]
  )

  const startCamera = async () => {
    setScanError('')

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      setScanError(
        'Camera access is unavailable in this browser. Upload a QR screenshot or paste the code below.'
      )
      return
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      })
      streamRef.current = stream
      setCameraActive(true)

      const video = videoRef.current
      if (!video) {
        stopCamera()
        return
      }
      video.srcObject = stream
      await video.play()

      const tick = () => {
        if (!streamRef.current || !videoRef.current) {
          return
        }
        const vid = videoRef.current
        if (vid.readyState >= vid.HAVE_ENOUGH_DATA && vid.videoWidth > 0) {
          const canvas = canvasRef.current || document.createElement('canvas')
          canvasRef.current = canvas
          canvas.width = vid.videoWidth
          canvas.height = vid.videoHeight
          const ctx = canvas.getContext('2d', { willReadFrequently: true })
          if (ctx) {
            ctx.drawImage(vid, 0, 0, canvas.width, canvas.height)
            const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height)
            const code = jsQR(imgData.data, imgData.width, imgData.height, {
              inversionAttempts: 'attemptBoth',
            })
            if (code?.data) {
              submitScannedValue(code.data)
              return
            }
          }
        }
        rafRef.current = requestAnimationFrame(tick)
      }

      rafRef.current = requestAnimationFrame(tick)
    } catch {
      stopCamera()
      setScanError(
        'Camera permission was denied or no camera was detected. Upload a QR image or enter the reference manually.'
      )
    }
  }

  const handleFileUpload = (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) {
      return
    }
    setScanError('')

    const reader = new FileReader()
    reader.onload = () => {
      const img = new Image()
      img.onload = () => {
        const canvas = canvasRef.current || document.createElement('canvas')
        canvasRef.current = canvas
        canvas.width = img.naturalWidth || img.width
        canvas.height = img.naturalHeight || img.height
        const ctx = canvas.getContext('2d', { willReadFrequently: true })
        if (!ctx) {
          setScanError('Unable to inspect uploaded image.')
          return
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height)
        const code = jsQR(imgData.data, imgData.width, imgData.height, {
          inversionAttempts: 'attemptBoth',
        })
        if (code?.data) {
          submitScannedValue(code.data)
        } else {
          setScanError(
            'No valid QR code found in the selected image. Please try a clearer screenshot or paste the code below.'
          )
        }
      }
      img.onerror = () => {
        setScanError('Could not read the selected image file.')
      }
      img.src = String(reader.result || '')
    }
    reader.readAsDataURL(file)
  }

  const handleManualSubmit = (event) => {
    event.preventDefault()
    if (!manualValue.trim()) {
      setScanError('Enter or scan a QR code payload before submitting.')
      return
    }
    submitScannedValue(manualValue)
  }

  const handleCloseModal = () => {
    if (isProcessing) {
      return
    }
    stopCamera()
    setScanError('')
    setManualValue('')
    onClose()
  }

  return (
    <Modal
      isOpen={isOpen}
      title={title}
      subtitle={subtitle}
      onClose={handleCloseModal}
    >
      <div className="space-y-4">
        <div className="overflow-hidden rounded-2xl border border-[#11121B]/15 bg-[#11121B]">
          {showCamera ? (
            <video
              ref={videoRef}
              playsInline
              muted
              className="h-56 w-full object-cover"
            />
          ) : (
            <div className="flex h-44 flex-col items-center justify-center gap-2 px-4 text-center text-white/80">
              <QrCode className="h-10 w-10 text-[#D4AF37]" aria-hidden="true" />
              <p className="text-xs text-[#FAF8F2]/80">
                Use live camera, upload a QR photo, or scan with a counter
                scanner below.
              </p>
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          {showCamera ? (
            <button
              type="button"
              onClick={stopCamera}
              className="inline-flex items-center gap-1.5 rounded-full border border-rose-300 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-800 hover:bg-rose-100"
            >
              <CameraOff className="h-3.5 w-3.5" aria-hidden="true" />
              Stop Camera
            </button>
          ) : (
            <button
              type="button"
              onClick={startCamera}
              disabled={isProcessing}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#11121B] px-4 py-2 text-xs font-semibold text-[#D4AF37] hover:bg-[#1E2030] disabled:opacity-60"
            >
              <Camera className="h-3.5 w-3.5" aria-hidden="true" />
              Scan with Camera
            </button>
          )}

          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#11121B]/20 bg-white px-4 py-2 text-xs font-semibold text-[#11121B] hover:bg-[#FAF8F2]">
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            Upload QR Image
            <input
              type="file"
              accept="image/*"
              onChange={handleFileUpload}
              disabled={isProcessing}
              className="hidden"
            />
          </label>
        </div>

        <form onSubmit={handleManualSubmit} className="space-y-2 border-t border-[#11121B]/10 pt-3">
          <label
            htmlFor="qr-manual-input"
            className="block text-xs font-semibold uppercase tracking-wider text-[#11121B]"
          >
            Scanner Input / Reference Code
          </label>
          <div className="flex flex-wrap gap-2 sm:flex-nowrap">
            <input
              id="qr-manual-input"
              type="text"
              value={manualValue}
              onChange={(e) => setManualValue(e.target.value)}
              disabled={isProcessing}
              placeholder={placeholder}
              className="w-full rounded-xl border border-[#11121B]/20 bg-white px-3 py-2 font-mono text-xs text-[#11121B] focus:border-[#D4AF37] focus:outline-none"
            />
            <button
              type="submit"
              disabled={isProcessing}
              className="shrink-0 rounded-full border border-[#D4AF37] bg-[#11121B] px-4 py-2 text-xs font-semibold text-[#D4AF37] hover:bg-[#1E2030] disabled:opacity-60"
            >
              {isProcessing ? 'Checking...' : submitLabel}
            </button>
          </div>
        </form>

        {scanError && (
          <ErrorMessage title="QR verification error" message={scanError} />
        )}
      </div>
    </Modal>
  )
}
