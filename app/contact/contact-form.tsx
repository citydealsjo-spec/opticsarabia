"use client"

import { useState } from "react"
import { toast } from "sonner"
import { CheckCircle2, Loader2, Mail, Send } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useLanguage } from "@/lib/i18n"

const inputClass =
  "w-full rounded-lg border border-border bg-background px-4 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"

type Topic = "order" | "selling" | "wholesale" | "other"

export function ContactForm() {
  const { t } = useLanguage()
  const c = t.contact
  const [form, setForm] = useState({
    name: "",
    email: "",
    topic: "order" as Topic,
    orderId: "",
    message: "",
    website: "", // honeypot
  })
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)

  const topicOptions: Array<{ value: Topic; label: string }> = [
    { value: "order", label: c.topicOrder },
    { value: "selling", label: c.topicSelling },
    { value: "wholesale", label: c.topicWholesale },
    { value: "other", label: c.topicOther },
  ]

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (sending) return
    if (form.name.trim().length < 2 || !/^\S+@\S+\.\S+$/.test(form.email.trim()) || form.message.trim().length < 10) {
      toast.error(c.invalidForm)
      return
    }
    setSending(true)
    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.name.trim(),
          email: form.email.trim(),
          topic: form.topic,
          orderId: form.orderId.trim(),
          message: form.message.trim(),
          website: form.website,
        }),
      })
      const data = (await res.json()) as { success?: boolean; error?: string }
      if (!res.ok || !data.success) throw new Error(data.error ?? c.error)
      setSent(true)
      toast.success(c.sent)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : c.error)
    } finally {
      setSending(false)
    }
  }

  if (sent) {
    return (
      <div className="rounded-2xl border border-border bg-background p-10 text-center shadow-sm">
        <CheckCircle2 className="mx-auto mb-4 size-14 text-primary" />
        <h1 className="mb-2 text-2xl font-bold">{c.sent}</h1>
        <p className="text-muted-foreground">{c.sentDesc}</p>
      </div>
    )
  }

  return (
    <div className="rounded-2xl border border-border bg-background p-8 shadow-sm sm:p-10">
      <div className="mb-8 flex items-start gap-4">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          <Mail className="size-6" />
        </span>
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{c.title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{c.desc}</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label htmlFor="contact-name" className="mb-1 block text-sm font-medium">
              {c.name}
            </label>
            <input
              id="contact-name"
              required
              minLength={2}
              maxLength={100}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="contact-email" className="mb-1 block text-sm font-medium">
              {c.email}
            </label>
            <input
              id="contact-email"
              required
              type="email"
              maxLength={200}
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className={inputClass}
              dir="ltr"
            />
          </div>
        </div>

        <div>
          <label htmlFor="contact-topic" className="mb-1 block text-sm font-medium">
            {c.topic}
          </label>
          <select
            id="contact-topic"
            value={form.topic}
            onChange={(e) => setForm({ ...form, topic: e.target.value as Topic })}
            className={inputClass}
          >
            {topicOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="contact-order" className="mb-1 block text-sm font-medium">
            {c.orderId}
          </label>
          <input
            id="contact-order"
            type="text"
            value={form.orderId}
            onChange={(e) => setForm({ ...form, orderId: e.target.value })}
            placeholder={c.orderIdPlaceholder}
            className={inputClass}
            dir="ltr"
          />
        </div>

        <div>
          <label htmlFor="contact-message" className="mb-1 block text-sm font-medium">
            {c.message}
          </label>
          <textarea
            id="contact-message"
            required
            rows={5}
            minLength={10}
            maxLength={2000}
            value={form.message}
            onChange={(e) => setForm({ ...form, message: e.target.value })}
            placeholder={c.messagePlaceholder}
            className={inputClass}
          />
        </div>

        {/* Honeypot: hidden from humans, irresistible to bots. */}
        <input
          type="text"
          name="website"
          value={form.website}
          onChange={(e) => setForm({ ...form, website: e.target.value })}
          tabIndex={-1}
          autoComplete="off"
          aria-hidden
          className="hidden"
        />

        <Button type="submit" className="w-full" size="lg" disabled={sending}>
          {sending ? <Loader2 className="size-4 mr-2 animate-spin" /> : <Send className="size-4 mr-2" />}
          {sending ? c.sending : c.send}
        </Button>
      </form>
    </div>
  )
}
