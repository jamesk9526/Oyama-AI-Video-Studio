import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, Expand, Film, LoaderCircle, RefreshCw, Sparkles, PanelTopOpen } from 'lucide-react'
import { MovieMediaThumbnail } from './MovieMediaThumbnail'
import type { GenerationJob } from '../types'
import type { H3ReviewCallbacks } from '../lib/continuationTypes'
import './h3-review.css'

export function H3TakeReview({ takes, selectedId, onSelect, acceptedId, onAccept, acceptReason, parent, qualityJobs, acceptedQualityIds, onAcceptQuality, onRegenerate, refinementReason, onRefine, sequenceUrl, sequenceStrip, onCancel, blurSensitive = false, fallbackUrl, onDetach }: H3ReviewCallbacks & {
  takes: GenerationJob[]; selectedId?: string; onSelect(id: string): void; acceptedId?: string; onAccept?(job: GenerationJob): void
  acceptReason?(job: GenerationJob): string; parent?: GenerationJob; qualityJobs: GenerationJob[]
  acceptedQualityIds?: Partial<Record<'refine' | 'h3', string>>; onAcceptQuality?(job: GenerationJob): void
  onDetach?(): void; onRegenerate?(): void; sequenceUrl?: string; sequenceStrip?: ReactNode; onCancel?(job: GenerationJob): Promise<void>; blurSensitive?: boolean; fallbackUrl?: string
}) {
  const [tab, setTab] = useState<'review' | 'refine'>('review')
  const [view, setView] = useState<'beat' | 'sequence'>('beat')
  const [expanded, setExpanded] = useState(false)
  const [compareId, setCompareId] = useState('')
  const [showB, setShowB] = useState(false)
  const [target, setTarget] = useState<'refine' | 'h3'>('refine')
  const [steps, setSteps] = useState(3)
  const [denoise, setDenoise] = useState(0.30)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const player = useRef<HTMLVideoElement>(null)
  const reviewRoot = useRef<HTMLElement>(null)
  const time = useRef(0)
  const playing = useRef(false)
  const versions = [...takes, ...qualityJobs]
  const selected = versions.find(job => job.id === selectedId) ?? takes[0]
  const compared = versions.find(job => job.id === compareId)
  const shown = showB && compared ? compared : selected
  const url = view === 'sequence' ? sequenceUrl : shown?.segmentOutputUrl ?? shown?.outputUrl ?? fallbackUrl
  const remember = () => { if (player.current) { time.current = player.current.currentTime; playing.current = !player.current.paused } }
  useEffect(() => { setCompareId(''); setShowB(false); setMessage(''); time.current = 0 }, [parent?.id])
  useEffect(() => {
    if (!expanded) return
    const previous = document.activeElement as HTMLElement | null
    const panel = reviewRoot.current
    panel?.querySelector<HTMLButtonElement>('button')?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setExpanded(false)
      if (event.key !== 'Tab') return
      const elements = Array.from(panel?.querySelectorAll<HTMLElement>('button:not(:disabled),select:not(:disabled),input:not(:disabled),video[controls]') ?? []).filter(element => element.getClientRects().length)
      const first = elements[0]; const last = elements.at(-1)
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
    }
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('keydown', onKey); previous?.focus() }
  }, [expanded])
  const pending = qualityJobs.find(job => ['queued', 'running'].includes(job.status))
  const reason = parent ? refinementReason(parent, target) : 'Accept a generation take before refining it.'
  const refine = async () => {
    if (!parent || reason || busy || pending) return
    setBusy(true); setMessage('Preparing saved-latent refinement…')
    try { const id = await onRefine(parent, { target, steps, denoise }); onSelect(id); setMessage('Quality version submitted. Review it when rendering finishes.') }
    catch (cause) { setMessage(cause instanceof Error ? cause.message : String(cause)) }
    finally { setBusy(false) }
  }
  return <section ref={reviewRoot} className={`h3-take-review ${expanded ? 'expanded' : ''}`} aria-label="H3 take review" role={expanded ? 'dialog' : undefined} aria-modal={expanded || undefined}>
    <header><strong>Preview & delivery</strong>{onDetach && <button type="button" className="icon-button" aria-label="Detach preview" onClick={onDetach}><PanelTopOpen size={16} /></button>}<button type="button" className="icon-button" aria-label={expanded ? 'Restore preview size' : 'Expand review'} aria-pressed={expanded} onClick={() => setExpanded(value => !value)}><Expand size={16} /></button></header>
    <div className="h3-review-toolbar"><div role="group" aria-label="Preview content"><button type="button" aria-pressed={view === 'beat'} onClick={() => { remember(); setView('beat') }}>Clip</button><button type="button" aria-pressed={view === 'sequence'} disabled={!sequenceUrl} onClick={() => { remember(); time.current = 0; setView('sequence') }}>Sequence</button></div><div role="group" aria-label="Review tools"><button type="button" aria-pressed={tab === 'review'} onClick={() => setTab('review')}>Review</button><button type="button" aria-pressed={tab === 'refine'} onClick={() => setTab('refine')}>Refine</button></div></div>
    <div className={`h3-review-player ${blurSensitive ? 'sensitive-preview' : ''}`}>
      {url ? <video ref={player} src={url} controls preload="metadata" aria-label={view === 'sequence' ? 'Selected branch preview' : 'Selected take preview'} onLoadedMetadata={event => { event.currentTarget.currentTime = Math.min(time.current, Math.max(0, event.currentTarget.duration - 0.04)); if (playing.current) void event.currentTarget.play().catch(() => undefined) }} onWaiting={() => setMessage('Buffering video…')} onCanPlay={() => setMessage(current => current === 'Buffering video…' ? '' : current)} onError={() => setMessage('Video could not be decoded. Verify its file or export it to another player.')} /> : <div className="h3-review-empty"><Film size={28} /><strong>{shown?.status === 'running' || shown?.status === 'queued' ? 'Rendering selected version…' : 'No playable take yet'}</strong><span>{shown?.error ?? 'Generate a take, then review it here.'}</span></div>}
    </div>
    <p className="h3-version-label">{view === 'sequence' ? 'Selected accepted branch' : shown ? `${shown.refinement ? shown.refinement.target === 'h3' ? 'H3 2× version' : 'Refined version' : 'Generation take'} · ${shown.width} × ${shown.height} · ${shown.status}` : fallbackUrl ? 'Incoming source · generate a take to compare' : 'Select a clip to begin'}</p>
    {sequenceStrip}
    {tab === 'review' && <>
      <div className="h3-take-cards" aria-label="Generation takes and quality versions">{versions.map((job, index) => <button type="button" key={job.id} className={selected?.id === job.id ? 'selected' : ''} aria-pressed={selected?.id === job.id} onClick={() => { remember(); onSelect(job.id); setShowB(false); setView('beat') }}><span>{(job.segmentOutputUrl ?? job.outputUrl) ? <MovieMediaThumbnail source={(job.segmentOutputUrl ?? job.outputUrl)!} posterUrl={job.thumbnailUrl} /> : <Film size={18} />}</span><strong>{job.refinement ? job.refinement.target === 'h3' ? 'H3 2×' : 'Refined' : `Take ${takes.length - index}`}</strong><small>{job.status}{job.id === acceptedId || (job.refinement && acceptedQualityIds?.[job.refinement.target] === job.id) ? ' · Accepted' : ''}</small></button>)}</div>
      {versions.filter(job => job.outputUrl).length > 1 && <div className="h3-ab-controls"><label>Compare with<select value={compareId} onChange={event => { remember(); setCompareId(event.target.value); setShowB(false) }}><option value="">Choose another version</option>{versions.filter(job => job.outputUrl && job.id !== selected?.id).map(job => <option key={job.id} value={job.id}>{job.refinement?.target ?? 'Take'} · {new Date(job.createdAt).toLocaleTimeString()}</option>)}</select></label><button type="button" disabled={!compared || view === 'sequence'} aria-pressed={showB} onClick={() => { remember(); setShowB(value => !value) }}>{showB ? 'B · show A' : 'A · show B'}</button></div>}
      {selected?.refinement ? <><button type="button" className="primary-button" disabled={selected.status !== 'completed' || !selected.outputUrl || !onAcceptQuality || selected.refinement.parentJobId !== parent?.id} onClick={() => onAcceptQuality?.(selected)}><Check size={15} />Accept quality version</button>{selected.refinement.parentJobId !== parent?.id && <small>This quality version belongs to an earlier take.</small>}</> : selected && onAccept && <><button type="button" className="primary-button" disabled={Boolean(acceptReason?.(selected)) || selected.id === acceptedId} onClick={() => onAccept(selected)}><Check size={15} />{selected.id === acceptedId ? 'Take accepted' : 'Accept take'}</button>{acceptReason?.(selected) && <small>{acceptReason(selected)}</small>}</>}
    </>}
    {tab === 'refine' && <div className="h3-refinement-controls"><p>Finalize the accepted take. The original and its continuity source are preserved.</p><label>Quality target<select value={target} onChange={event => { const value = event.target.value as 'refine' | 'h3'; setTarget(value); setSteps(value === 'h3' ? 6 : 3); setDenoise(value === 'h3' ? 0.35 : 0.30) }}><option value="refine">Refine · same resolution</option><option value="h3">H3 2× · refine and upscale</option></select></label><details><summary>Advanced refinement</summary><label>Steps<input type="number" min={1} max={30} value={steps} onChange={event => setSteps(Math.max(1, Math.min(30, Math.round(Number(event.target.value)) || 1)))} /></label><label>Strength<input type="number" min={0.01} max={0.99} step={0.01} value={denoise} onChange={event => setDenoise(Math.max(0.01, Math.min(0.99, Number(event.target.value) || 0.01)))} /></label></details><button type="button" className="primary-button" disabled={Boolean(reason) || busy || Boolean(pending)} onClick={() => void refine()}>{busy || pending ? <LoaderCircle size={15} className="spin" /> : <Sparkles size={15} />}Finalize accepted clip</button>{reason && <p>{reason}</p>}{reason && onRegenerate && <button type="button" className="secondary-button" onClick={onRegenerate}><RefreshCw size={15} />Generate new version</button>}</div>}
    {shown && ['queued', 'running'].includes(shown.status) && <div className="h3-quality-status"><progress max={100} value={shown.progress} aria-label="Render progress" /><p role="status">{shown.status === 'queued' ? 'Version queued' : 'Rendering selected version'}</p><small>{shown.progressLabel}</small>{onCancel && <button type="button" onClick={() => void onCancel(shown).catch(cause => setMessage(String(cause)))}>Cancel render</button>}</div>}
    {shown?.error && <p role="alert">{shown.error}</p>}
    {message && <p role="status" aria-live="polite">{message}</p>}
  </section>
}
