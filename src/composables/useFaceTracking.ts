import type { Ref } from 'vue'
import { useAppStore } from '@/stores/app'
import type { TrackingError } from '@/types'
import { writeTrackingPref } from '@/utils/trackingPrefs'

// MediaPipe types (loaded from CDN-style npm package)
declare class FaceDetection {
  constructor(opts: { locateFile: (file: string) => string })
  setOptions(opts: { model: string; minDetectionConfidence: number }): void
  onResults(cb: (results: FaceDetectionResults) => void): void
  send(opts: { image: HTMLVideoElement }): Promise<void>
}

interface FaceDetectionResults {
  detections?: Array<{
    boundingBox: {
      xCenter?: number
      yCenter?: number
      width?: number
      height?: number
      originX?: number
      originY?: number
    }
  }>
}

/** Convert normalised face coordinates to world-space eye position. */
export function faceToWorldPosition(
  fx: number,
  fy: number,
  faceW: number,
  screenW: number,
  screenH: number,
  eyeDefaultZ: number,
  movementScale: number,
  webcamOffsetX: number,
  webcamOffsetY: number,
  nearPlane: number,
): { x: number; y: number; z: number } {
  const x = -(fx - 0.5) * screenW * movementScale + webcamOffsetX
  const y = -(fy - 0.5) * screenH * movementScale + webcamOffsetY
  const refFaceW = 0.25
  const depthScale = refFaceW / Math.max(faceW, 0.05)
  const z = Math.max(eyeDefaultZ * depthScale, nearPlane + 1)
  return { x, y, z }
}

/** Status-panel text for each failure. */
export const TRACKING_ERROR_STATUS: Record<TrackingError, string> = {
  'camera-blocked': 'Camera blocked',
  'camera-missing': 'No camera found',
  'camera-busy': 'Camera in use',
  'camera-unavailable': 'Camera unavailable',
  'tracker-failed': 'Head tracking failed to load',
  'motion-blocked': 'Motion blocked',
  'motion-unsupported': 'Motion not supported',
}

/** Map a getUserMedia rejection to the reason we show the visitor. */
export function classifyCameraError(err: unknown): TrackingError {
  const name = err instanceof Error || err instanceof DOMException ? err.name : ''
  switch (name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
    case 'SecurityError':
      return 'camera-blocked'
    case 'NotFoundError':
    case 'DevicesNotFoundError':
    case 'OverconstrainedError':
      return 'camera-missing'
    case 'NotReadableError':
    case 'TrackStartError':
    case 'AbortError':
      return 'camera-busy'
    default:
      return 'camera-unavailable'
  }
}

export function useFaceTracking(videoRef: Ref<HTMLVideoElement | null>) {
  const store = useAppStore()
  let faceDetector: FaceDetection | null = null
  let detecting = false

  async function loadDetector(): Promise<FaceDetection> {
    if (faceDetector) return faceDetector
    // Dynamically import mediapipe — the npm package exposes global-style modules
    const { FaceDetection: FD } = await import('@mediapipe/face_detection')
    const detector = new FD({
      locateFile: (file: string) =>
        `https://cdn.jsdelivr.net/npm/@mediapipe/face_detection/${file}`,
    })
    detector.setOptions({ model: 'short', minDetectionConfidence: 0.5 })
    detector.onResults(onFaceResults)
    faceDetector = detector
    return detector
  }

  function fail(error: TrackingError, err: unknown) {
    console.error('Camera error:', err)
    store.trackingError = error
    store.statusText = TRACKING_ERROR_STATUS[error]
    store.isTrackingStarting = false
    // Bring the card back so the visitor sees what happened and can retry
    store.showInstructions = true
  }

  /** Start head tracking. Safe to call again after a failure (Try again). */
  async function start(): Promise<boolean> {
    const videoElement = videoRef.value
    if (!videoElement || store.isTrackingStarting) return false
    if (detecting) return true

    store.isTrackingStarting = true
    store.trackingError = null
    store.statusText = 'Starting camera'

    // Ask for the camera first so the permission prompt appears straight away
    let stream: MediaStream
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new DOMException('getUserMedia is not available', 'NotSupportedError')
      }
      stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 640, height: 480, facingMode: 'user' },
      })
    } catch (err) {
      fail(classifyCameraError(err), err)
      return false
    }

    try {
      await loadDetector()
      videoElement.srcObject = stream
      if (videoElement.readyState < 1) {
        await new Promise<void>((r) => {
          videoElement.onloadedmetadata = () => r()
        })
      }
    } catch (err) {
      for (const track of stream.getTracks()) track.stop()
      fail('tracker-failed', err)
      return false
    }

    store.inputMode = 'camera'
    store.isTrackingActive = true
    store.isTrackingStarting = false
    store.statusText = 'Tracking active'
    store.showInstructions = false
    writeTrackingPref('enabled')
    detecting = true
    detectLoop()
    return true
  }

  async function detectLoop() {
    if (!detecting || !faceDetector || !videoRef.value) return
    if (videoRef.value.readyState >= 2) {
      await faceDetector.send({ image: videoRef.value })
    }
    requestAnimationFrame(detectLoop)
  }

  function onFaceResults(results: FaceDetectionResults) {
    // A result can still arrive after stop(); it must not move the eye again
    if (!detecting || !results.detections || results.detections.length === 0) return

    const det = results.detections[0]!
    const bbox = det.boundingBox

    let fx: number, fy: number, faceW: number
    if (bbox.xCenter !== undefined) {
      fx = bbox.xCenter
      fy = bbox.yCenter ?? 0.5
      faceW = bbox.width || 0.2
    } else {
      const w = bbox.width || 0.2
      const h = bbox.height || 0.2
      fx = (bbox.originX || 0) + w / 2
      fy = (bbox.originY || 0) + h / 2
      faceW = w
    }

    const dims = store.dimensions
    const pos = faceToWorldPosition(
      fx, fy, faceW,
      dims.screenW, dims.screenH, dims.eyeDefaultZ,
      store.config.movementScale,
      store.config.webcamOffsetX, store.config.webcamOffsetY,
      store.config.nearPlane,
    )

    store.targetEye.x = pos.x
    store.targetEye.y = pos.y
    store.targetEye.z = pos.z
  }

  /** Turn head tracking off: release the camera and hand the view back to the pointer. */
  function stop() {
    detecting = false
    const video = videoRef.value
    const stream = video?.srcObject as MediaStream | null | undefined
    for (const track of stream?.getTracks() ?? []) track.stop()
    if (video) video.srcObject = null
    store.isTrackingActive = false
    store.inputMode = 'pointer'
    store.statusText = 'Waiting for camera'
    store.targetEye.x = 0
    store.targetEye.y = 0
    store.targetEye.z = store.dimensions.eyeDefaultZ
  }

  return { start, stop }
}
