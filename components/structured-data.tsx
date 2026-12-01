import { serializeJsonLd, type JsonLdObject } from "@/lib/structured-data"

/** Render one JSON-LD object as a script tag in the page head/body. */
export function JsonLd({ data }: { data: JsonLdObject }) {
  return (
    <script
      type="application/ld+json"
      // serializeJsonLd escapes `<` so no `</script>` can appear inside.
      dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }}
    />
  )
}
