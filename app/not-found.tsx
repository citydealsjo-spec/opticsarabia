import Link from "next/link"
import { Button } from "@/components/ui/button"
import { SearchX } from "lucide-react"

export default function NotFound() {
  return (
    <main className="min-h-screen bg-muted/30 flex items-center justify-center px-4">
      <div className="max-w-md w-full text-center bg-background rounded-2xl border border-border shadow-sm p-8">
        <div className="inline-flex size-16 items-center justify-center rounded-full bg-muted text-muted-foreground mb-6">
          <SearchX className="size-8" />
        </div>
        <h1 className="text-3xl font-bold mb-2">404</h1>
        <h2 className="text-xl font-semibold mb-2">Page not found</h2>
        <p className="text-muted-foreground mb-8">
          The page or product you are looking for does not exist or is no longer available.
        </p>
        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <Link href="/">
            <Button>Back to Home</Button>
          </Link>
          <Link href="/#marketplace">
            <Button variant="outline">Browse Marketplace</Button>
          </Link>
        </div>
      </div>
    </main>
  )
}
