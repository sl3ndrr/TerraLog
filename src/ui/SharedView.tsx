import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import type { CountryCatalog, WorldGeometry } from '../data/catalog'
import type { ColorTheme } from '../data/useTheme'
import type { SharePayloadV1 } from '../domain/types'
import type { MapFocus } from '../map/camera'
import { WorldMap } from '../map/WorldMap'
import { DetailLayout } from './DetailLayout'
import { LinkPreview } from './LinkPreview'
import { sharedContent, SharedDetails } from './SharePanel'

const unmarked = new Set<string>()
export function SharedView({ world, geometry, theme, mapFallback, payload, onClose }: {
  world: CountryCatalog
  geometry?: WorldGeometry
  theme: ColorTheme
  mapFallback: ReactNode
  payload: SharePayloadV1
  onClose: () => void
}) {
  const [selection, setSelection] = useState<number | null>(null)
  const { place, visit } = sharedContent(payload, selection)
  const country = world.byId.get(place.countryId)!
  const focus = useMemo<MapFocus>(() => ({
    key: String(selection), point: place.point,
    country: place.kind === 'country' ? country : undefined,
  }), [place, country, selection])
  return <DetailLayout detailKey="shared" onClose={onClose}
    map={geometry ? <WorldMap world={world} geometry={geometry} theme={theme}
      focus={focus} selected={null} visited={unmarked} cities={[]}
      sharedCountry={place.countryId} sharedMarker={place} /> : mapFallback}
    detail={<SharedDetails country={country} payload={payload} selection={selection} onSelect={setSelection} />}
    preview={<LinkPreview key={String(selection)} link={visit?.link ?? null} />} />
}
