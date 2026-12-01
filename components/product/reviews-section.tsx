"use client"

import { useCallback, useEffect, useState } from "react"
import { toast } from "sonner"
import { auth } from "@/lib/firebase"
import { onAuthStateChanged, type User as FirebaseUser } from "firebase/auth"
import { Star } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useLanguage } from "@/lib/i18n"

type ReviewRow = {
  id: string
  buyerName: string
  rating: number
  comment: string
  lang: string
  createdAtMs: number | null
}

type Aggregate = { avg: number; count: number }

type Eligibility = { eligible: boolean; reason: string }

const inputCls =
  "w-full rounded-lg border border-border bg-background px-4 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"

function Stars({ value, size = "size-4" }: { value: number; size?: string }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${value}/5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          className={`${size} ${n <= Math.round(value) ? "fill-amber-400 text-amber-400" : "text-muted-foreground/40"}`}
        />
      ))}
    </span>
  )
}

/** Verified-purchase reviews for one product, with a write form for eligible buyers. */
export function ReviewsSection({
  productId,
  fallbackRating,
}: {
  productId: string
  fallbackRating: number
}) {
  const { t, lang } = useLanguage()
  const r = t.reviews

  const [reviews, setReviews] = useState<ReviewRow[]>([])
  const [aggregate, setAggregate] = useState<Aggregate | null>(null)
  const [loading, setLoading] = useState(true)
  const [user, setUser] = useState<FirebaseUser | null>(null)
  const [eligibility, setEligibility] = useState<Eligibility | null>(null)
  const [rating, setRating] = useState(0)
  const [comment, setComment] = useState("")
  const [submitting, setSubmitting] = useState(false)

  const loadReviews = useCallback(async () => {
    try {
      const res = await fetch(`/api/reviews?productId=${encodeURIComponent(productId)}`)
      const data = (await res.json()) as {
        success?: boolean
        reviews?: ReviewRow[]
        aggregate?: Aggregate
      }
      if (data.success) {
        setReviews(data.reviews ?? [])
        setAggregate(data.aggregate ?? null)
      }
    } catch {
      /* leave the section empty — product page still works */
    } finally {
      setLoading(false)
    }
  }, [productId])

  // Public review list — external data source subscription; state updates
  // happen only after the fetch resolves, never synchronously in the effect.
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const res = await fetch(`/api/reviews?productId=${encodeURIComponent(productId)}`)
        const data = (await res.json()) as {
          success?: boolean
          reviews?: ReviewRow[]
          aggregate?: Aggregate
        }
        if (!cancelled && data.success) {
          setReviews(data.reviews ?? [])
          setAggregate(data.aggregate ?? null)
        }
      } catch {
        /* leave the section empty — product page still works */
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [productId])

  // Auth state drives the write form + eligibility preflight.
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser)
      if (!currentUser) {
        setEligibility(null)
        return
      }
      try {
        const token = await currentUser.getIdToken()
        const res = await fetch(
          `/api/reviews/eligibility?productId=${encodeURIComponent(productId)}`,
          { headers: { Authorization: `Bearer ${token}` } },
        )
        const data = (await res.json()) as Eligibility
        setEligibility(data)
      } catch {
        setEligibility({ eligible: false, reason: "server_error" })
      }
    })
    return () => unsub()
  }, [productId])

  const submitReview = async (e: React.FormEvent) => {
    e.preventDefault()
    if (submitting || !user) return
    if (rating < 1) {
      toast.error(r.ratingRequired)
      return
    }
    setSubmitting(true)
    try {
      const token = await user.getIdToken()
      const res = await fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ productId, rating, comment: comment.trim(), lang }),
      })
      const data = (await res.json()) as {
        success?: boolean
        reason?: string
        review?: ReviewRow
      }
      if (!res.ok || !data.success || !data.review) {
        const reasons: Record<string, string> = {
          signin: r.signInToReview,
          already_reviewed: r.alreadyReviewed,
          not_eligible: r.eligibleOnly,
          invalid: r.ratingRequired,
          server_error: r.loadFailed,
        }
        toast.error(reasons[data.reason ?? "server_error"] ?? r.loadFailed)
        return
      }
      toast.success(r.thanks)
      const ratings = reviews.map((x) => x.rating).concat(rating)
      const sum = ratings.reduce((s, x) => s + x, 0)
      setAggregate({ avg: Math.round((sum / ratings.length) * 10) / 10, count: ratings.length })
      setRating(0)
      setComment("")
      setEligibility({ eligible: false, reason: "already_reviewed" })
      void loadReviews()
    } catch {
      toast.error(r.loadFailed)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section className="mt-12" aria-label={r.title}>
      <div className="bg-background rounded-2xl border border-border shadow-sm overflow-hidden">
        <div className="px-6 py-5 border-b border-border bg-muted/20 flex items-center justify-between gap-4">
          <h2 className="text-xl font-semibold">{r.title}</h2>
          <div className="flex items-center gap-3">
            <Stars value={aggregate && aggregate.count > 0 ? aggregate.avg : fallbackRating} />
            <span className="text-sm text-muted-foreground">
              {aggregate && aggregate.count > 0
                ? `${aggregate.avg.toFixed(1)} · ${
                    aggregate.count === 1 ? r.oneReview : r.basedOn.replace("{n}", String(aggregate.count))
                  }`
                : `${fallbackRating.toFixed(1)}`}
            </span>
          </div>
        </div>

        <div className="p-6 space-y-6">
          {/* Write form */}
          {user && eligibility?.eligible ? (
            <form onSubmit={submitReview} className="rounded-xl border border-border p-5 space-y-4">
              <h3 className="font-semibold">{r.writeTitle}</h3>
              <div>
                <span className="text-sm text-muted-foreground block mb-2">{r.ratingLabel}</span>
                <div className="flex items-center gap-1" role="radiogroup" aria-label={r.ratingLabel}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      role="radio"
                      aria-checked={rating === n}
                      aria-label={`${n}/5`}
                      className="p-0.5 focus-visible:outline-2 focus-visible:outline-primary rounded"
                      onClick={() => setRating(n)}
                    >
                      <Star
                        className={`size-7 transition-colors ${
                          n <= rating ? "fill-amber-400 text-amber-400" : "text-muted-foreground/40 hover:text-amber-300"
                        }`}
                      />
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label htmlFor="review-comment" className="text-sm text-muted-foreground block mb-2">
                  {r.commentLabel}
                </label>
                <textarea
                  id="review-comment"
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder={r.commentPlaceholder}
                  rows={4}
                  minLength={10}
                  maxLength={1000}
                  required
                  className={inputCls}
                />
                <p className="text-xs text-muted-foreground mt-1" dir="ltr">
                  {comment.trim().length}/1000
                </p>
              </div>
              <Button type="submit" disabled={submitting}>
                {submitting ? r.submitting : r.submit}
              </Button>
            </form>
          ) : user && eligibility && !eligibility.eligible ? (
            eligibility.reason === "already_reviewed" ? (
              <p className="text-sm text-muted-foreground">{r.alreadyReviewed}</p>
            ) : eligibility.reason === "not_eligible" ? (
              <p className="text-sm text-muted-foreground">{r.eligibleOnly}</p>
            ) : null
          ) : user ? null : (
            <p className="text-sm text-muted-foreground">{r.signInToReview}</p>
          )}

          {/* Review list */}
          {loading ? (
            <p className="text-sm text-muted-foreground py-4">{r.submitting}</p>
          ) : reviews.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4">{r.noReviews}</p>
          ) : (
            <ul className="divide-y divide-border">
              {reviews.map((review) => (
                <li key={review.id} className="py-4 first:pt-0">
                  <div className="flex items-center justify-between gap-4 mb-1">
                    <span className="font-medium text-sm">{review.buyerName}</span>
                    <span className="inline-flex items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 text-primary px-2 py-0.5 text-xs font-medium">
                        {r.verifiedBuyer}
                      </span>
                      <Stars value={review.rating} size="size-3.5" />
                    </span>
                  </div>
                  <p className="text-sm text-foreground/90 whitespace-pre-line">{review.comment}</p>
                  {review.createdAtMs ? (
                    <p className="text-xs text-muted-foreground mt-1">
                      {new Date(review.createdAtMs).toLocaleDateString(lang === "ar" ? "ar-JO" : "en-GB")}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  )
}
