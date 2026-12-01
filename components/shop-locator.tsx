"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import {
  APIProvider,
  Map as GoogleMap,
  AdvancedMarker,
  Pin,
  InfoWindow,
  useMap,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
  APILoadingStatus,
} from "@vis.gl/react-google-maps"
import { collection, getDocs, limit, query } from "firebase/firestore"
import { db } from "@/lib/firebase"
import { useLanguage } from "@/lib/i18n"
import { MapPin, Navigation, Store, ExternalLink, LocateFixed, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"

type LatLng = { lat: number; lng: number }

type ShopDoc = {
  id: string
  name: string
  city: string
  slug?: string
  about?: string
  whatsapp?: string
  lat?: number
  lng?: number
  address?: string
  is_verified?: boolean
}

type LocatedShop = {
  shop: ShopDoc
  position: LatLng
  distanceKm: number
}

const JORDAN_CITY_COORDS: Record<string, LatLng> = {
  Amman: { lat: 31.9539, lng: 35.9106 },
  Zarqa: { lat: 32.0728, lng: 36.088 },
  Irbid: { lat: 32.5568, lng: 35.8469 },
  Aqaba: { lat: 29.5321, lng: 35.0063 },
  Salt: { lat: 32.0392, lng: 35.7272 },
  Madaba: { lat: 31.7197, lng: 35.7939 },
  Mafraq: { lat: 32.3429, lng: 36.208 },
  Jerash: { lat: 32.2747, lng: 35.8961 },
  "Ma'an": { lat: 30.1927, lng: 35.7249 },
  Tafilah: { lat: 30.8337, lng: 35.6122 },
  Karak: { lat: 31.1853, lng: 35.7048 },
  Ajloun: { lat: 32.3326, lng: 35.7517 },
}

const CITIES = Object.keys(JORDAN_CITY_COORDS)

function haversineDistanceKm(a: LatLng, b: LatLng): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const R = 6371
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const sinLat = Math.sin(dLat / 2)
  const sinLng = Math.sin(dLng / 2)
  const h = sinLat * sinLat + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h))
}

function getMapsApiKey(): string {
  return process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || ""
}

function ShopMarker({
  item,
  rank,
  isSelected,
  onSelect,
  onClose,
  isAr,
}: {
  item: LocatedShop
  rank: number
  isSelected: boolean
  onSelect: () => void
  onClose: () => void
  isAr: boolean
}) {
  const [markerRef, marker] = useAdvancedMarkerRef()
  const { shop, position, distanceKm } = item
  const href = `/shop/${shop.slug || shop.id}`

  return (
    <>
      <AdvancedMarker ref={markerRef} position={position} onClick={onSelect} title={shop.name} zIndex={isSelected ? 50 : 10}>
        <Pin
          background={isSelected ? "#0f766e" : "#0f172a"}
          borderColor={isSelected ? "#115e59" : "#334155"}
          glyphColor="#ffffff"
          scale={isSelected ? 1.2 : 1.05}
        >
          <span className="text-[11px] font-bold">{rank}</span>
        </Pin>
      </AdvancedMarker>
      {isSelected && marker ? (
        <InfoWindow anchor={marker} maxWidth={280} onCloseClick={onClose}>
          <div className="p-1 text-slate-900" dir={isAr ? "rtl" : "ltr"}>
            <p className="text-[10px] font-bold uppercase tracking-wider text-teal-700">#{rank} · {shop.city}</p>
            <h4 className="mt-0.5 text-sm font-extrabold leading-tight">{shop.name}</h4>
            <div className="mt-2 space-y-1 text-xs text-slate-600">
              <p className="flex justify-between gap-3"><span>{isAr ? "المسافة" : "Distance"}</span><span className="font-bold text-slate-900">{distanceKm.toFixed(1)} {isAr ? "كم" : "km"}</span></p>
              {shop.address ? <p className="text-[11px]">{shop.address}</p> : null}
            </div>
            <div className="mt-3 flex gap-2 border-t border-slate-100 pt-2">
              <a href={href} className="flex-1 rounded-lg bg-teal-700 px-2.5 py-1.5 text-center text-xs font-bold text-white hover:bg-teal-800">
                {isAr ? "عرض المتجر" : "View shop"}
              </a>
              <a
                href={`https://www.google.com/maps/dir/?api=1&destination=${position.lat},${position.lng}`}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-200"
              >
                {isAr ? "الاتجاهات" : "Directions"}
              </a>
            </div>
          </div>
        </InfoWindow>
      ) : null}
    </>
  )
}

function MapCameraController({ center, zoom, nonce }: { center: LatLng; zoom: number; nonce: number }) {
  const map = useMap()
  useEffect(() => {
    if (!map) return
    map.panTo(center)
    map.setZoom(zoom)
  }, [map, center, zoom, nonce])
  return null
}

function InteractiveMapPane({
  locatedShops,
  referencePoint,
  selectedShopId,
  onSelectShop,
  focus,
  isAr,
}: {
  locatedShops: LocatedShop[]
  referencePoint: LatLng
  selectedShopId: string | null
  onSelectShop: (id: string | null) => void
  focus: { center: LatLng; zoom: number; nonce: number }
  isAr: boolean
}) {
  const status = useApiLoadingStatus()
  if (status === APILoadingStatus.FAILED || status === APILoadingStatus.AUTH_FAILURE) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center bg-muted/40 p-6 text-center text-muted-foreground">
        <MapPin className="mb-2 size-8" />
        <p className="font-semibold text-foreground">{isAr ? "تعذر تحميل الخريطة" : "Map unavailable"}</p>
        <p className="mt-1 max-w-sm text-xs">{isAr ? "يمكنك استخدام قائمة المتاجر وفتح الاتجاهات مباشرة." : "Use the shop list and open directions directly."}</p>
      </div>
    )
  }

  return (
    <GoogleMap
      mapId="DEMO_MAP_ID"
      defaultCenter={referencePoint}
      defaultZoom={11}
      gestureHandling="greedy"
      mapTypeControl={false}
      streetViewControl={false}
      fullscreenControl
      style={{ width: "100%", height: "100%" }}
    >
      <MapCameraController center={focus.center} zoom={focus.zoom} nonce={focus.nonce} />
      <AdvancedMarker position={referencePoint} zIndex={40} title={isAr ? "نقطة البحث" : "Reference point"}>
        <Pin background="#2563eb" borderColor="#1d4ed8" glyphColor="#ffffff" scale={1.0}>
          <span className="text-[11px] font-bold">◎</span>
        </Pin>
      </AdvancedMarker>
      {locatedShops.map((item, idx) => (
        <ShopMarker
          key={item.shop.id}
          item={item}
          rank={idx + 1}
          isSelected={selectedShopId === item.shop.id}
          onSelect={() => onSelectShop(item.shop.id)}
          onClose={() => onSelectShop(null)}
          isAr={isAr}
        />
      ))}
    </GoogleMap>
  )
}

export function ShopLocator() {
  const { lang } = useLanguage()
  const isAr = lang === "ar"
  const mapsApiKey = useMemo(() => getMapsApiKey(), [])

  const [shops, setShops] = useState<ShopDoc[]>([])
  const [loading, setLoading] = useState(true)
  const [referenceCity, setReferenceCity] = useState("Amman")
  const [cityFilter, setCityFilter] = useState("ALL")
  const [userLocation, setUserLocation] = useState<LatLng | null>(null)
  const [geoLoading, setGeoLoading] = useState(false)
  const [geoError, setGeoError] = useState<string | null>(null)
  const [selectedShopId, setSelectedShopId] = useState<string | null>(null)
  const [focus, setFocus] = useState({ center: JORDAN_CITY_COORDS.Amman, zoom: 11, nonce: 0 })

  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        const snap = await getDocs(query(collection(db, "shops"), limit(60)))
        if (cancelled) return
        const docs: ShopDoc[] = snap.docs.map((d) => {
          const data = d.data() as Record<string, unknown>
          return {
            id: d.id,
            name: typeof data.name === "string" ? data.name : d.id,
            city: typeof data.city === "string" ? data.city : "Amman",
            slug: typeof data.slug === "string" ? data.slug : undefined,
            about: typeof data.about === "string" ? data.about : undefined,
            whatsapp: typeof data.whatsapp === "string" ? data.whatsapp : undefined,
            lat: typeof data.lat === "number" ? data.lat : undefined,
            lng: typeof data.lng === "number" ? data.lng : undefined,
            address: typeof data.address === "string" ? data.address : undefined,
            is_verified: data.is_verified === true,
          }
        })
        setShops(docs)
      } catch (e) {
        console.error("Failed to load shops for locator", e)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [])

  const referencePoint = userLocation || JORDAN_CITY_COORDS[referenceCity] || JORDAN_CITY_COORDS.Amman

  const locatedShops = useMemo<LocatedShop[]>(() => {
    const cityCounts: Record<string, number> = {}
    const enriched = shops.map((shop) => {
      let position: LatLng
      if (typeof shop.lat === "number" && typeof shop.lng === "number") {
        position = { lat: shop.lat, lng: shop.lng }
      } else {
        const base = JORDAN_CITY_COORDS[shop.city] || JORDAN_CITY_COORDS.Amman
        const seen = cityCounts[shop.city] || 0
        cityCounts[shop.city] = seen + 1
        if (seen === 0) position = base
        else {
          const angle = seen * 2.1
          const radius = 0.012 * Math.ceil(seen / 2)
          position = {
            lat: Number((base.lat + Math.sin(angle) * radius).toFixed(5)),
            lng: Number((base.lng + Math.cos(angle) * radius).toFixed(5)),
          }
        }
      }
      return { shop, position, distanceKm: haversineDistanceKm(referencePoint, position) }
    })
    const filtered = cityFilter === "ALL" ? enriched : enriched.filter((s) => s.shop.city === cityFilter)
    return filtered.sort((a, b) => a.distanceKm - b.distanceKm)
  }, [shops, referencePoint, cityFilter])

  const requestLocation = useCallback(() => {
    if (!("geolocation" in navigator)) {
      setGeoError(isAr ? "المتصفح لا يدعم تحديد الموقع." : "Geolocation is not supported.")
      return
    }
    setGeoLoading(true)
    setGeoError(null)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude }
        setUserLocation(coords)
        setGeoLoading(false)
        setSelectedShopId(null)
        setFocus((p) => ({ center: coords, zoom: 12, nonce: p.nonce + 1 }))
      },
      () => {
        setGeoLoading(false)
        setGeoError(isAr ? "تعذر تحديد موقعك. اختر مدينة مرجعية." : "Could not get your location. Choose a reference city.")
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 },
    )
  }, [isAr])

  const onReferenceCityChange = (city: string) => {
    setReferenceCity(city)
    setUserLocation(null)
    setGeoError(null)
    setSelectedShopId(null)
    const center = JORDAN_CITY_COORDS[city] || JORDAN_CITY_COORDS.Amman
    setFocus((p) => ({ center, zoom: 11, nonce: p.nonce + 1 }))
  }

  const focusShop = (item: LocatedShop) => {
    setSelectedShopId(item.shop.id)
    setFocus((p) => ({ center: item.position, zoom: 13, nonce: p.nonce + 1 }))
  }

  if (!loading && shops.length === 0) return null

  return (
    <section id="shop-locator" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
      <div className="overflow-hidden rounded-3xl border border-border bg-card shadow-sm">
        <div className="border-b border-border bg-gradient-to-r from-background via-background to-primary/5 p-5 sm:p-6">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-primary">
                <MapPin className="size-4" />
                {isAr ? "مواقع محلات البصريات" : "Optical Shop Locations"}
              </span>
              <h2 className="mt-2 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                {isAr ? "اعثر على أقرب متجر بصريات" : "Find the nearest optics shop"}
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {isAr ? "رتّب المتاجر حسب المسافة من موقعك أو من مدينة مرجعية." : "Sort shops by distance from your location or a reference city."}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="default" size="sm" onClick={requestLocation} disabled={geoLoading} className="rounded-xl">
                {geoLoading ? <Loader2 className="size-4 animate-spin" /> : <LocateFixed className="size-4" />}
                {isAr ? "استخدم موقعي" : "Use my location"}
              </Button>
              <label className="flex items-center gap-2 rounded-xl border border-border bg-background px-3 py-2 text-xs">
                <span className="text-muted-foreground">{isAr ? "بالقرب من" : "Near"}</span>
                <select value={referenceCity} onChange={(e) => onReferenceCityChange(e.target.value)} className="bg-transparent font-semibold text-foreground outline-none">
                  {CITIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
              <label className="flex items-center gap-2 rounded-xl border border-border bg-background px-3 py-2 text-xs">
                <span className="text-muted-foreground">{isAr ? "المدينة" : "Filter"}</span>
                <select value={cityFilter} onChange={(e) => setCityFilter(e.target.value)} className="bg-transparent font-semibold text-foreground outline-none">
                  <option value="ALL">{isAr ? "كل المدن" : "All cities"}</option>
                  {CITIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
            </div>
          </div>
          {geoError ? <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">{geoError}</p> : null}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12">
          <div className="max-h-[460px] overflow-y-auto border-b border-border lg:col-span-5 lg:border-b-0 lg:border-e">
            {loading ? (
              <div className="flex items-center justify-center py-16"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>
            ) : locatedShops.length === 0 ? (
              <div className="p-8 text-center text-sm text-muted-foreground">{isAr ? "لا توجد متاجر في هذه المدينة." : "No shops found for this city."}</div>
            ) : (
              locatedShops.map((item, index) => {
                const selected = selectedShopId === item.shop.id
                const href = `/shop/${item.shop.slug || item.shop.id}`
                return (
                  <div
                    key={item.shop.id}
                    onClick={() => focusShop(item)}
                    className={`cursor-pointer border-b border-border/70 p-4 transition-colors last:border-b-0 ${selected ? "bg-primary/5" : "hover:bg-muted/40"}`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-start gap-3">
                        <span className={`mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold ${index === 0 ? "bg-primary text-primary-foreground" : "bg-muted text-foreground"}`}>
                          {index + 1}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-foreground">{item.shop.name}</p>
                          <p className="text-xs text-muted-foreground">{item.shop.city}{item.shop.address ? ` · ${item.shop.address}` : ""}</p>
                        </div>
                      </div>
                      <span className="shrink-0 rounded-full bg-muted px-2 py-1 text-[11px] font-semibold text-foreground">
                        {item.distanceKm < 1 ? `${Math.round(item.distanceKm * 1000)} ${isAr ? "م" : "m"}` : `${item.distanceKm.toFixed(1)} ${isAr ? "كم" : "km"}`}
                      </span>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2 ps-10">
                      <a href={href} onClick={(e) => e.stopPropagation()} className="inline-flex items-center gap-1 rounded-lg bg-foreground px-3 py-1.5 text-xs font-semibold text-background hover:opacity-90">
                        <Store className="size-3.5" /> {isAr ? "عرض المتجر" : "Open shop"}
                      </a>
                      <a
                        href={`https://www.google.com/maps/dir/?api=1&destination=${item.position.lat},${item.position.lng}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-muted"
                      >
                        <Navigation className="size-3.5" /> {isAr ? "الاتجاهات" : "Directions"}
                      </a>
                    </div>
                  </div>
                )
              })
            )}
          </div>

          <div className="h-[380px] bg-muted/30 sm:h-[440px] lg:col-span-7 lg:h-[460px]">
            {mapsApiKey ? (
              <APIProvider apiKey={mapsApiKey} libraries={["marker"]}>
                <InteractiveMapPane
                  locatedShops={locatedShops}
                  referencePoint={referencePoint}
                  selectedShopId={selectedShopId}
                  onSelectShop={setSelectedShopId}
                  focus={focus}
                  isAr={isAr}
                />
              </APIProvider>
            ) : (
              <div className="flex h-full flex-col items-center justify-center p-6 text-center">
                <div className="rounded-2xl border border-border bg-background p-6 shadow-sm">
                  <MapPin className="mx-auto mb-3 size-8 text-primary" />
                  <p className="font-semibold text-foreground">{isAr ? "خريطة Google تحتاج مفتاح API" : "Google Maps needs an API key"}</p>
                  <p className="mt-1 max-w-md text-sm text-muted-foreground">
                    {isAr
                      ? "أضف NEXT_PUBLIC_GOOGLE_MAPS_API_KEY لعرض الخريطة التفاعلية. ما زالت قائمة المتاجر والمسافات والاتجاهات تعمل."
                      : "Set NEXT_PUBLIC_GOOGLE_MAPS_API_KEY to enable the interactive map. The shop list, distances, and directions still work."}
                  </p>
                  <div className="mt-4 flex justify-center">
                    <a href="https://developers.google.com/maps/documentation/javascript/get-api-key" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
                      {isAr ? "كيفية الحصول على المفتاح" : "Get an API key"} <ExternalLink className="size-3.5" />
                    </a>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
