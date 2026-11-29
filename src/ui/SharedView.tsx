import { useMemo, useState } from 'react'
import type { WorldData } from '../data/catalog'
import type { SharePayloadV1 } from '../domain/types'
import type { MapFocus } from '../map/camera'
import { WorldMap } from '../map/WorldMap'
import { DetailLayout } from './DetailLayout'
import { LinkPreview } from './LinkPreview'
import { sharedContent, SharedDetails } from './SharePanel'

const unmarked = new Set<string>()
export function SharedView({ world, payload, onClose }: { world: WorldData; payload: SharePayloadV1; onClose: () => void }) {
  const [selection, setSelection] = useState<number | null>(null)
  const { place, visit } = sharedContent(payload, selection)
  const country = world.byId.get(place.countryId)!
  const focus = useMemo<MapFocus>(() => ({
    key: String(selection), point: place.point,
    country: place.kind === 'country' ? country : undefined,
  }), [place, country, selection])
  return <DetailLayout detailKey="shared" onClose={onClose}
    map={<WorldMap world={world} focus={focus} selected={null} visited={unmarked} cities={[]}
      sharedCountry={place.countryId} sharedMarker={place} />}
    detail={<SharedDetails country={country} payload={payload} selection={selection} onSelect={setSelection} />}
    preview={<LinkPreview key={String(selection)} link={visit?.link ?? null} />} />
}
