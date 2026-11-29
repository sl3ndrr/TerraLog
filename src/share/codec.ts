import type { SharePayloadV1 } from '../domain/types'
import type { Validation } from '../domain/validation'

export const SHARE_URL_LIMIT = 8192
export const SHARE_DATA_LIMIT = 64 * 1024
export const INVALID_SHARE = 'Dieser Reiselink kann nicht geöffnet werden'
const prefix = '#share=1.'

function base64url(bytes: Uint8Array) {
  const text: string[] = []
  for (let index = 0; index < bytes.length; index += 0x4000) {
    text.push(String.fromCharCode(...bytes.subarray(index, index + 0x4000)))
  }
  return btoa(text.join('')).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

function compressedBytes(hash: string) {
  if (!hash.startsWith(prefix)) throw new Error(INVALID_SHARE)
  const data = hash.slice(prefix.length)
  if (!/^[A-Za-z0-9_-]+$/.test(data) || data.length % 4 === 1) throw new Error(INVALID_SHARE)
  const binary = atob(data.replaceAll('-', '+').replaceAll('_', '/'))
  const bytes = Uint8Array.from(binary, char => char.charCodeAt(0))
  if (base64url(bytes) !== data) throw new Error(INVALID_SHARE)
  return bytes
}

export async function encodeShare(payload: SharePayloadV1, site: URL, validation: Validation) {
  const valid = validation.share.parse(payload)
  const bytes = new TextEncoder().encode(JSON.stringify(valid))
  if (bytes.length > SHARE_DATA_LIMIT) throw new Error('Freigabe ist zu groß. Wähle weniger Besuche oder kürze die Notiz.')
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'))
  const compressed = new Uint8Array(await new Response(stream).arrayBuffer())
  const address = new URL(site)
  address.search = ''
  address.hash = prefix + base64url(compressed)
  if (address.href.length > SHARE_URL_LIMIT) throw new Error('Der Freigabelink ist zu lang. Wähle weniger Besuche oder kürze die Notiz.')
  return address.href
}

async function decodeGzip(bytes: Uint8Array<ArrayBuffer>) {
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  const text: string[] = []
  let size = 0
  try {
    while (true) {
      const chunk = await reader.read()
      if (chunk.done) break
      size += chunk.value.byteLength
      if (size > SHARE_DATA_LIMIT) throw new Error(INVALID_SHARE)
      text.push(decoder.decode(chunk.value, { stream: true }))
    }
    text.push(decoder.decode())
    return text.join('')
  } catch (error) {
    await reader.cancel().catch(() => undefined)
    throw error
  } finally { reader.releaseLock() }
}

export async function decodeShare(address: URL, validation: Validation): Promise<SharePayloadV1> {
  try {
    if (address.href.length > SHARE_URL_LIMIT || address.search) throw new Error(INVALID_SHARE)
    const bytes = compressedBytes(address.hash)
    const json: unknown = JSON.parse(await decodeGzip(bytes))
    return validation.share.parse(json)
  } catch {
    throw new Error(INVALID_SHARE)
  }
}
