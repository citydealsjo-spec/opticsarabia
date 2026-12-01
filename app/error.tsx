"use client"

import Link from "next/link"
import { useEffect } from "react"
import { Button } from "@/components/ui/button"
import { AlertTriangle } from "lucide-react"

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    console.error("[app] Unhandled error:", error)
  }, [error])

  return (
    <main className="min-h-screen bg-muted/30 flex items-center justify-center px-4">
      <div className="max-w-md w-full text-center bg-background rounded-2xl border border-border shadow-sm p-8">
        <div className="inline-flex size-16 items-center justify-center rounded-full bg-amber-100 text-amber-600 mb-6">
          <AlertTriangle className="size-8" />
        </div>
        <h1 className="text-2xl font-bold mb-2">Something went wrong</h1>
        <p className="text-muted-foreground mb-8">
          An unexpected error occurred. Please try again — if the problem persists, contact
          support.
        </p>
        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <Button onClick={() => reset()}>Try Again</Button>
          <Link href="/">
            <Button variant="outline" className="w-full sm:w-auto">
              Back to Home
            </Button>
          </Link>
        </div>
      </div>
    </main>
  )
}
