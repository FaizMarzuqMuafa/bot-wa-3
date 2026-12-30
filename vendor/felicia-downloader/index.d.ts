export interface mediaitem {
  type: 'video' | 'image' | 'audio' | 'file'
  url: string
  quality?: string | null
  ext?: string
  filename?: string
  size?: string | null
  stream_url?: string | null
  thumbnail?: string
}

export interface errordetail {
  provider: string
  code: string
  message: string
}

export interface hasil_sukses {
  status: true
  platform: string
  url: string
  title: string
  author: string
  thumbnail: string | null
  media: mediaitem[]
  audio: { url: string; title?: string; ext: string } | null
  duration?: string | null
}

export interface hasil_gagal {
  status: false
  code: 'url_tidak_ditemukan' | 'platform_tidak_didukung' | 'provider_tidak_ada' | 'semua_provider_gagal' | 'error_internal'
  error: string
  platform?: string
  url?: string
  errors?: errordetail[]
}

export type hasil = hasil_sukses | hasil_gagal

export interface opsi {
  platform?: string
  quality?: string
  audio_only?: boolean
  lempar?: boolean
}

export type provider = (url: string, opts?: opsi) => Promise<Omit<hasil_sukses, 'status' | 'platform' | 'url'>>

export function download(input: string, opts?: opsi): Promise<hasil>
export function detect(input: string): string | null
export function extract_url(teks: string): string | null
export function config(opts: { cobalt_instances?: string[]; cobalt_auth?: string | null; timeout?: number }): any
export function add_provider(platform: string, fn: provider, opts?: { first?: boolean }): void
export function supported(): string[]
export const tiktokdl: typeof download
export const ttdl: typeof download
export const instagramdl: typeof download
export const igdl: typeof download
export const youtubedl: typeof download
export const ytdl: typeof download
export const facebookdl: typeof download
export const fbdl: typeof download
export const twitterdl: typeof download
export const twdl: typeof download
export const capcutdl: typeof download
export const ccdl: typeof download
export const teraboxdl: typeof download
export const tbdl: typeof download
export const mediafiredl: typeof download
export const mfdl: typeof download
export const feliciadl: typeof import('./index')
