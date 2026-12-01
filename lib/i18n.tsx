"use client"

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react"
import { translations, type Lang } from "./translations"

export type { Lang }
export { translations }

export type Dict = Omit<(typeof translations)["en"], "dir"> & {
  dir: "rtl" | "ltr"
}

type LanguageContextValue = {
  lang: Lang
  dir: "rtl" | "ltr"
  t: Dict
  toggle: () => void
  setLang: (l: Lang) => void
}

const LanguageContext = createContext<LanguageContextValue | null>(null)

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>("ar")

  useEffect(() => {
    const savedLang = localStorage.getItem("preferred-lang") as Lang | null
    if (savedLang && (savedLang === "ar" || savedLang === "en")) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setLang(savedLang)
    }
  }, [])

  useEffect(() => {
    document.documentElement.setAttribute("lang", lang)
    document.documentElement.setAttribute("dir", lang === "ar" ? "rtl" : "ltr")
    localStorage.setItem("preferred-lang", lang)
  }, [lang])

  const value: LanguageContextValue = {
    lang,
    dir: lang === "ar" ? "rtl" : "ltr",
    t: translations[lang],
    toggle: () => setLang((l) => (l === "ar" ? "en" : "ar")),
    setLang,
  }

  return (
    <LanguageContext.Provider value={value}>
      {children}
    </LanguageContext.Provider>
  )
}

export function useLanguage() {
  const ctx = useContext(LanguageContext)
  if (!ctx) {
    throw new Error("useLanguage must be used within a LanguageProvider")
  }
  return ctx
}
