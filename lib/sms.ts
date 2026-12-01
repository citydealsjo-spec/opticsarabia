/**
 * Pluggable SMS sender for OTP delivery.
 *
 * Providers:
 *  - "twilio":   TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN / TWILIO_FROM_NUMBER
 *                (any Twilio-compatible API works with minor changes)
 *  - "console":  dev fallback — the message is logged server-side only.
 *
 * SMS_PROVIDER selects explicitly; when unset, Twilio is used automatically
 * when its credentials exist, otherwise the console provider.
 */

export type SmsMessage = { to: string; body: string }
export type SmsSendResult = { ok: boolean; provider: string; error?: string }
export type SmsSender = { id: string; send: (msg: SmsMessage) => Promise<SmsSendResult> }

export function otpSmsBody(code: string, lang: "ar" | "en"): string {
  if (lang === "ar") {
    return `نظّارات جو: رمز التحقق الخاص بك هو ${code}. صالح لمدة 10 دقائق. لا تشاركه مع أي أحد.`
  }
  return `NazaratJO: your verification code is ${code}. Valid for 10 minutes. Do not share it with anyone.`
}

const twilioSender: SmsSender = {
  id: "twilio",
  async send({ to, body }) {
    const sid = process.env.TWILIO_ACCOUNT_SID?.trim()
    const token = process.env.TWILIO_AUTH_TOKEN?.trim()
    const from = process.env.TWILIO_FROM_NUMBER?.trim()
    if (!sid || !token || !from) {
      return { ok: false, provider: "twilio", error: "Twilio credentials are not configured" }
    }

    try {
      const res = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`,
        {
          method: "POST",
          headers: {
            Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`,
            "content-type": "application/x-www-form-urlencoded",
          },
          body: new URLSearchParams({ To: to, From: from, Body: body }).toString(),
        },
      )
      if (!res.ok) {
        const text = await res.text().catch(() => "")
        return { ok: false, provider: "twilio", error: `HTTP ${res.status}: ${text.slice(0, 200)}` }
      }
      return { ok: true, provider: "twilio" }
    } catch (error) {
      return {
        ok: false,
        provider: "twilio",
        error: error instanceof Error ? error.message : "network error",
      }
    }
  },
}

const consoleSender: SmsSender = {
  id: "console",
  async send({ to, body }) {
    console.info(`[sms:console] to=${to} body="${body}"`)
    return { ok: true, provider: "console" }
  },
}

export function getSmsSender(): SmsSender {
  const explicit = process.env.SMS_PROVIDER?.trim().toLowerCase()
  if (explicit === "twilio") return twilioSender
  if (explicit === "console") return consoleSender

  const hasTwilio =
    Boolean(process.env.TWILIO_ACCOUNT_SID?.trim()) &&
    Boolean(process.env.TWILIO_AUTH_TOKEN?.trim()) &&
    Boolean(process.env.TWILIO_FROM_NUMBER?.trim())
  if (hasTwilio) return twilioSender
  return consoleSender
}
