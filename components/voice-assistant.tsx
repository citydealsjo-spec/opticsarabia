"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import Image from "next/image"
import Link from "next/link"
import { GoogleGenAI, type FunctionCall, type LiveServerMessage, type Session } from "@google/genai"
import { Loader2, Mic, MicOff, X } from "lucide-react"
import { useLanguage } from "@/lib/i18n"
import { MicCapture, PcmPlayer, floatTo16BitPcmBase64 } from "@/lib/voice/audio"

type VoiceProduct = {
  id: string
  name: string
  price: number
  currency: string
  brand?: string
  shop?: string
  city?: string
  inStock: boolean
  imageUrl?: string
  url: string
}

type Msg =
  | { id: string; kind: "text"; role: "user" | "assistant"; text: string }
  | { id: string; kind: "cards"; products: VoiceProduct[] }

type Status = "idle" | "connecting" | "live"

const STR = {
  ar: {
    open: "المساعد الصوتي",
    title: "مساعد نظارات JO الصوتي",
    hint: "اضغط على الميكروفون وتحدث، مثلاً: «أريد نظارة شمسية بأقل من 50 دينار».",
    start: "ابدأ المحادثة",
    stop: "إنهاء",
    connecting: "جارٍ الاتصال…",
    listening: "أستمع إليك…",
    close: "إغلاق",
    errRate: "طلبات كثيرة، حاول لاحقًا.",
    errMic: "تعذّر الوصول إلى الميكروفون. تأكد من السماح به في المتصفح.",
    errGeneric: "تعذّر بدء المحادثة الصوتية.",
    ended: "انتهت الجلسة. اضغط للبدء من جديد.",
    jod: "د.أ",
    out: "غير متوفر",
  },
  en: {
    open: "Voice assistant",
    title: "NazaratJO voice assistant",
    hint: 'Tap the mic and speak, e.g. "Show me sunglasses under 50 JOD".',
    start: "Start talking",
    stop: "End",
    connecting: "Connecting…",
    listening: "Listening…",
    close: "Close",
    errRate: "Too many requests, try again later.",
    errMic: "Couldn't access the microphone. Please allow it in your browser.",
    errGeneric: "Couldn't start the voice session.",
    ended: "Session ended. Tap to start again.",
    jod: "JOD",
    out: "Out of stock",
  },
} as const

let uid = 0
const nextId = () => `m${++uid}`

export function VoiceAssistant() {
  const { lang, dir } = useLanguage()
  const s = STR[lang === "en" ? "en" : "ar"]

  const [open, setOpen] = useState(false)
  const [status, setStatus] = useState<Status>("idle")
  const [error, setError] = useState<string | null>(null)
  const [messages, setMessages] = useState<Msg[]>([])

  const langRef = useRef(lang)
  const sessionRef = useRef<Session | null>(null)
  const micRef = useRef<MicCapture | null>(null)
  const playerRef = useRef<PcmPlayer | null>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const current = useRef<{ user: string | null; assistant: string | null }>({ user: null, assistant: null })
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    langRef.current = lang
  }, [lang])

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" })
  }, [messages])

  const appendText = useCallback((role: "user" | "assistant", text: string) => {
    const other = role === "user" ? "assistant" : "user"
    current.current[other] = null
    const existing = current.current[role]
    if (!existing) {
      const id = nextId()
      current.current[role] = id
      setMessages((m) => [...m, { id, kind: "text", role, text }])
    } else {
      setMessages((m) =>
        m.map((x) => (x.id === existing && x.kind === "text" ? { ...x, text: x.text + text } : x)),
      )
    }
  }, [])

  const stop = useCallback(async () => {
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = null
    const session = sessionRef.current
    sessionRef.current = null
    try {
      session?.close()
    } catch {
      /* already closed */
    }
    const mic = micRef.current
    const player = playerRef.current
    micRef.current = null
    playerRef.current = null
    await mic?.stop()
    await player?.close()
    current.current = { user: null, assistant: null }
    setStatus("idle")
  }, [])

  const runTools = useCallback(async (calls: FunctionCall[]) => {
    const functionResponses = await Promise.all(
      calls.map(async (call) => {
        try {
          const res = await fetch("/api/voice/tools", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ name: call.name, lang: langRef.current, args: call.args ?? {} }),
          })
          if (!res.ok) throw new Error(String(res.status))
          const data = (await res.json()) as { total: number; products: VoiceProduct[] }
          if (data.products.length) {
            setMessages((m) => [...m, { id: nextId(), kind: "cards", products: data.products }])
          }
          return { id: call.id, name: call.name, response: { output: data } }
        } catch {
          return { id: call.id, name: call.name, response: { error: "Search failed. Tell the shopper and offer to retry." } }
        }
      }),
    )
    sessionRef.current?.sendToolResponse({ functionResponses })
  }, [])

  const onMessage = useCallback(
    (msg: LiveServerMessage) => {
      const content = msg.serverContent
      if (content?.interrupted) playerRef.current?.stop()

      for (const part of content?.modelTurn?.parts ?? []) {
        if (part.inlineData?.data) playerRef.current?.enqueue(part.inlineData.data)
      }
      if (content?.inputTranscription?.text) appendText("user", content.inputTranscription.text)
      if (content?.outputTranscription?.text) appendText("assistant", content.outputTranscription.text)
      if (content?.turnComplete) current.current = { user: null, assistant: null }

      const calls = msg.toolCall?.functionCalls
      if (calls?.length) void runTools(calls)
    },
    [appendText, runTools],
  )

  const start = useCallback(async () => {
    setError(null)
    setStatus("connecting")
    try {
      const res = await fetch("/api/voice/token", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ lang: langRef.current }),
      })
      if (res.status === 429) throw new Error("rate")
      if (!res.ok) throw new Error("token")
      const { token, model, maxSeconds } = (await res.json()) as {
        token: string
        model: string
        maxSeconds: number
      }

      playerRef.current = new PcmPlayer()
      const ai = new GoogleGenAI({ apiKey: token })
      // Config (system prompt, voice, tools) is locked into the token server-side.
      sessionRef.current = await ai.live.connect({
        model,
        callbacks: {
          onmessage: onMessage,
          onerror: () => setError(s.errGeneric),
          onclose: () => {
            if (sessionRef.current) {
              setError(s.ended)
              void stop()
            }
          },
        },
      })

      micRef.current = new MicCapture()
      try {
        await micRef.current.start((chunk) => {
          sessionRef.current?.sendRealtimeInput({
            audio: { data: floatTo16BitPcmBase64(chunk), mimeType: "audio/pcm;rate=16000" },
          })
        })
      } catch {
        throw new Error("mic")
      }

      setStatus("live")
      timerRef.current = setTimeout(() => {
        setError(s.ended)
        void stop()
      }, Math.max(30, maxSeconds - 5) * 1000)
    } catch (e) {
      await stop()
      const code = e instanceof Error ? e.message : ""
      setError(code === "rate" ? s.errRate : code === "mic" ? s.errMic : s.errGeneric)
    }
  }, [onMessage, s, stop])

  // Always release the mic / sockets when the component unmounts.
  useEffect(() => {
    return () => {
      void stop()
    }
  }, [stop])

  const close = () => {
    void stop()
    setOpen(false)
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={s.open}
        className="fixed bottom-24 end-24 z-40 flex size-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary md:bottom-5"
      >
        <Mic className="size-6" />
      </button>

      {open && (
        <div
          dir={dir}
          role="dialog"
          aria-label={s.title}
          className="fixed bottom-44 end-5 z-50 flex max-h-[70vh] w-[min(92vw,22rem)] flex-col overflow-hidden rounded-2xl border bg-background text-foreground shadow-2xl md:bottom-24"
        >
          <div className="flex items-center justify-between border-b px-4 py-3">
            <p className="text-sm font-semibold">{s.title}</p>
            <button type="button" onClick={close} aria-label={s.close} className="rounded-md p-1 hover:bg-muted">
              <X className="size-4" />
            </button>
          </div>

          <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-3 text-sm">
            {messages.length === 0 && <p className="text-muted-foreground">{s.hint}</p>}
            {messages.map((m) =>
              m.kind === "text" ? (
                <div key={m.id} className={m.role === "user" ? "flex justify-end" : "flex justify-start"}>
                  <p
                    className={
                      m.role === "user"
                        ? "max-w-[85%] rounded-2xl bg-primary px-3 py-2 text-primary-foreground"
                        : "max-w-[85%] rounded-2xl bg-muted px-3 py-2"
                    }
                  >
                    {m.text}
                  </p>
                </div>
              ) : (
                <ul key={m.id} className="space-y-2">
                  {m.products.map((p) => (
                    <li key={p.id}>
                      <Link
                        href={p.url}
                        onClick={() => setOpen(false)}
                        className="flex items-center gap-3 rounded-xl border p-2 hover:bg-muted"
                      >
                        {p.imageUrl ? (
                          <Image
                            src={p.imageUrl}
                            alt={p.name}
                            width={56}
                            height={56}
                            unoptimized
                            className="size-14 shrink-0 rounded-lg object-cover"
                          />
                        ) : (
                          <div className="size-14 shrink-0 rounded-lg bg-muted" />
                        )}
                        <div className="min-w-0">
                          <p className="truncate font-medium">{p.name}</p>
                          <p className="text-xs text-muted-foreground">
                            {[p.brand, p.shop].filter(Boolean).join(" · ")}
                          </p>
                          <p className="text-sm font-semibold">
                            {p.price} {s.jod}
                            {!p.inStock && <span className="ms-2 text-xs font-normal text-destructive">{s.out}</span>}
                          </p>
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              ),
            )}
          </div>

          <div className="border-t px-4 py-3">
            {error && <p className="mb-2 text-xs text-destructive">{error}</p>}
            {status === "idle" && (
              <button
                type="button"
                onClick={() => void start()}
                className="flex w-full items-center justify-center gap-2 rounded-full bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground"
              >
                <Mic className="size-4" /> {s.start}
              </button>
            )}
            {status === "connecting" && (
              <div className="flex items-center justify-center gap-2 py-2.5 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" /> {s.connecting}
              </div>
            )}
            {status === "live" && (
              <button
                type="button"
                onClick={() => void stop()}
                className="flex w-full items-center justify-center gap-2 rounded-full bg-destructive px-4 py-2.5 text-sm font-medium text-white"
              >
                <MicOff className="size-4" /> {s.stop} · {s.listening}
              </button>
            )}
          </div>
        </div>
      )}
    </>
  )
}
