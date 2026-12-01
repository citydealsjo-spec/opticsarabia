"use client"

import { createContext, useCallback, useContext, useEffect, useMemo, useState, ReactNode } from "react"
import { onAuthStateChanged, type User as FirebaseUser } from "firebase/auth"
import { auth } from "@/lib/firebase"
import { getUserProfile, isAdminUser as checkAdminRegistry, type UserProfile } from "@/lib/auth-service"
import { homeFor, isVendorRole } from "@/lib/roles"

type AuthContextType = {
  user: FirebaseUser | null
  profile: UserProfile | null
  loading: boolean
  /** Platform admin — decided ONLY by the admins/{uid} registry. */
  isAdmin: boolean
  /** Optics shop or wholesaler (users.role). */
  isShopOwner: boolean
  isSuspended: boolean
  /** Landing page for the current identity. */
  home: string
  /** Re-read profile + admin registry (e.g. after vendor registration). */
  refresh: () => Promise<void>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<FirebaseUser | null>(null)
  const [profile, setProfile] = useState<UserProfile | null>(null)
  const [loading, setLoading] = useState(true)
  const [isAdmin, setIsAdmin] = useState(false)

  const load = useCallback(async (currentUser: FirebaseUser | null) => {
    if (!currentUser) {
      setUser(null)
      setProfile(null)
      setIsAdmin(false)
      return
    }
    // Profile and admin registry are independent — one failing must not hide the other.
    const [p, admin] = await Promise.all([
      getUserProfile(currentUser.uid).catch((error) => {
        console.error("[auth] profile load failed:", error)
        return null
      }),
      checkAdminRegistry(currentUser.uid).catch((error) => {
        console.error("[auth] admin registry load failed:", error)
        return false
      }),
    ])
    setUser(currentUser)
    setProfile(p)
    setIsAdmin(admin)
  }, [])

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      try {
        await load(currentUser)
      } finally {
        setLoading(false)
      }
    })
    return () => unsubscribe()
  }, [load])

  const refresh = useCallback(async () => {
    await load(auth.currentUser)
  }, [load])

  const signOut = useCallback(async () => {
    const { signOut: doSignOut } = await import("./auth-service")
    await doSignOut()
    try {
      await fetch("/api/auth/session", { method: "DELETE" })
    } catch {
      /* best-effort */
    }
  }, [])

  const value = useMemo<AuthContextType>(
    () => ({
      user,
      profile,
      loading,
      isAdmin,
      isShopOwner: isVendorRole(profile?.role),
      isSuspended: profile?.status === "suspended",
      home: homeFor({ isAdmin, role: profile?.role }),
      refresh,
      signOut,
    }),
    [user, profile, loading, isAdmin, refresh, signOut],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider")
  }
  return context
}
