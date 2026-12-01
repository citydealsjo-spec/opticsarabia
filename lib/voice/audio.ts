// Browser-only Web Audio helpers for the voice assistant.

export const INPUT_RATE = 16000 // mic -> Gemini
export const OUTPUT_RATE = 24000 // Gemini -> speakers

export function floatTo16BitPcmBase64(float32: Float32Array): string {
  const pcm = new Int16Array(float32.length)
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]))
    pcm[i] = s < 0 ? s * 0x8000 : s * 0x7fff
  }
  const bytes = new Uint8Array(pcm.buffer)
  let binary = ""
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  }
  return btoa(binary)
}

export function base64ToFloat32(b64: string): Float32Array {
  const binary = atob(b64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  const pcm = new Int16Array(bytes.buffer, 0, Math.floor(bytes.length / 2))
  const out = new Float32Array(pcm.length)
  for (let i = 0; i < pcm.length; i++) out[i] = pcm[i] / 0x8000
  return out
}

const WORKLET_SRC = `
class Cap extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(2048); this.n = 0 }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0]
    if (!ch) return true
    for (let i = 0; i < ch.length; i++) {
      this.buf[this.n++] = ch[i]
      if (this.n === this.buf.length) { this.port.postMessage(this.buf.slice(0)); this.n = 0 }
    }
    return true
  }
}
registerProcessor("cap", Cap)
`

/** Captures the mic at 16 kHz and calls onChunk with ~128 ms Float32 frames. */
export class MicCapture {
  private ctx: AudioContext | null = null
  private stream: MediaStream | null = null
  private node: AudioWorkletNode | null = null

  async start(onChunk: (samples: Float32Array) => void) {
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    })
    this.ctx = new AudioContext({ sampleRate: INPUT_RATE })
    const url = URL.createObjectURL(new Blob([WORKLET_SRC], { type: "application/javascript" }))
    try {
      await this.ctx.audioWorklet.addModule(url)
    } finally {
      URL.revokeObjectURL(url)
    }
    const source = this.ctx.createMediaStreamSource(this.stream)
    this.node = new AudioWorkletNode(this.ctx, "cap")
    this.node.port.onmessage = (e: MessageEvent<Float32Array>) => onChunk(e.data)
    source.connect(this.node) // not connected to destination: no mic echo
  }

  async stop() {
    this.node?.disconnect()
    this.stream?.getTracks().forEach((t) => t.stop())
    await this.ctx?.close().catch(() => {})
    this.node = null
    this.stream = null
    this.ctx = null
  }
}

/** Gapless 24 kHz PCM playback with instant barge-in (stop). */
export class PcmPlayer {
  private ctx: AudioContext
  private nextStart = 0
  private sources = new Set<AudioBufferSourceNode>()

  constructor() {
    this.ctx = new AudioContext({ sampleRate: OUTPUT_RATE })
  }

  enqueue(b64: string) {
    const samples = base64ToFloat32(b64)
    if (!samples.length) return
    const buffer = this.ctx.createBuffer(1, samples.length, OUTPUT_RATE)
    buffer.copyToChannel(new Float32Array(samples), 0)
    const src = this.ctx.createBufferSource()
    src.buffer = buffer
    src.connect(this.ctx.destination)
    this.nextStart = Math.max(this.nextStart, this.ctx.currentTime)
    src.start(this.nextStart)
    this.nextStart += buffer.duration
    this.sources.add(src)
    src.onended = () => this.sources.delete(src)
  }

  /** Call on `interrupted` (user spoke over the bot) or when ending the call. */
  stop() {
    this.sources.forEach((s) => {
      try {
        s.stop()
      } catch {
        /* already stopped */
      }
    })
    this.sources.clear()
    this.nextStart = 0
  }

  async close() {
    this.stop()
    await this.ctx.close().catch(() => {})
  }
}
