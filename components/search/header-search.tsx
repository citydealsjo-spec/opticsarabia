"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Search, Loader2 } from "lucide-react"
import { useLanguage } from "@/lib/i18n"

type Suggestion = {
  id: string
  name: string
  price: number
  imageUrl?: string
  category: string
}

/** Debounced header search with autocomplete, submits to /search. */
export function HeaderSearch({ className = "" }: { className?: string }) {
  const router = useRouter()
  const { t, lang } = useLanguage()
  const [value, setValue] = useState("")
  const [suggestions, setSuggestions] = useState<Suggestion[]>([])
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const boxRef = useRef<HTMLDivElement>(null)

  // Debounced autocomplete — all state updates happen inside the async timer
  // callback (an external-system subscription), never synchronously in the effect.
  useEffect(() => {
    const q = value.trim()
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      if (q.length < 2) {
        setSuggestions([])
        setOpen(false)
        setLoading(false)
        return
      }
      setLoading(true)
      try {
        const res = await fetch(
          `/api/search/suggest?q=${encodeURIComponent(q)}&lang=${lang}`,
          { signal: controller.signal },
        )
        const data = (await res.json()) as { suggestions?: Suggestion[] }
        setSuggestions(data.suggestions ?? [])
        setOpen(true)
      } catch {
        /* aborted or offline — keep previous suggestions */
      } finally {
        setLoading(false)
      }
    }, 250)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [value, lang])

  // Close on outside click
  useEffect(() => {
    function onClick(event: MouseEvent) {
      if (boxRef.current && !boxRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener("mousedown", onClick)
    return () => document.removeEventListener("mousedown", onClick)
  }, [])

  const submit = () => {
    const q = value.trim()
    if (!q) return
    setOpen(false)
    router.push(`/search?q=${encodeURIComponent(q)}`)
  }

  return (
    <div ref={boxRef} className={`relative ${className}`}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
        role="search"
      >
        <div className="flex items-center rounded-lg border border-border bg-background focus-within:border-primary focus-within:ring-1 focus-within:ring-primary">
          <input
            type="search"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onFocus={() => suggestions.length > 0 && setOpen(true)}
            placeholder={t.search.placeholder}
            aria-label={t.search.placeholder}
            className="w-full bg-transparent px-3 py-1.5 text-sm outline-none"
          />
          <button
            type="submit"
            aria-label={t.search.searchBtn}
            className="px-2.5 py-1.5 text-muted-foreground hover:text-primary"
          >
            {loading ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />}
          </button>
        </div>
      </form>

      {open && suggestions.length > 0 && (
        <ul className="absolute z-50 mt-1.5 w-full min-w-72 rounded-xl border border-border bg-background shadow-lg overflow-hidden">
          {suggestions.map((s) => (
            <li key={s.id}>
              <Link
                href={`/product/${s.id}`}
                onClick={() => setOpen(false)}
                className="flex items-center gap-3 px-3 py-2 hover:bg-muted/60"
              >
                {s.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={s.imageUrl}
                    alt=""
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="size-9 rounded-md object-cover border border-border"
                  />
                ) : (
                  <span className="size-9 rounded-md bg-muted flex items-center justify-center">
                    <Search className="size-4 text-muted-foreground" />
                  </span>
                )}
                <span className="flex-1 min-w-0">
                  <span className="block text-sm truncate">{s.name}</span>
                  <span className="block text-xs text-muted-foreground">{s.price.toFixed(2)} JOD</span>
                </span>
              </Link>
            </li>
          ))}
          <li className="border-t border-border">
            <button
              type="button"
              onClick={submit}
              className="w-full px-3 py-2 text-sm font-medium text-primary hover:bg-muted/60 text-start"
            >
              {t.search.viewAllResults}
            </button>
          </li>
        </ul>
      )}
    </div>
  )
}
