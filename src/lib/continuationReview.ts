import { createId } from './createId'
import { continuationBeatSignature, continuationLineage, normalizeContinuationSources } from './continuation'
import type { ContinueBeat, ContinueScript } from './continuationTypes'
import type { GenerationJob } from '../types'

export const continuationStorageKey = 'oyama.continue.script.v2'
export const defaultContinuity = () => ({ dialogueMode: 'inherit' as const, contextFrames: 22, blendFrames: 0, carryAudio: true })
export const newBeat = (name = 'Beat 1'): ContinueBeat => ({ id: createId(), name, prompt: '', duration: 5, frameTime: 0, cameraOverride: '', continuityBreak: false, replacements: {}, sourceMode: 'original' })
export const emptyScript = (): ContinueScript => ({ version: 2, id: createId(), videoName: '', mode: 'text', method: 'last', continuity: defaultContinuity(), beats: [newBeat()], acceptedJobIds: {}, acceptedQualityIds: {} })

export function readContinuationScript(text: string | null): ContinueScript {
  try {
    const raw = JSON.parse(text || 'null')
    if (!raw || ![1, 2].includes(raw.version) || !Array.isArray(raw.beats) || typeof raw.id !== 'string') return emptyScript()
    const beats: ContinueBeat[] = raw.beats.filter((beat: ContinueBeat) => beat && typeof beat.id === 'string').map((beat: ContinueBeat & { branchFromBeatId?: string }, index: number) => ({
      ...newBeat(), ...beat, name: typeof beat.name === 'string' ? beat.name : `Beat ${index + 1}`, prompt: typeof beat.prompt === 'string' ? beat.prompt : '',
      duration: Math.max(1, Math.min(15, Number(beat.duration) || 5)), frameTime: Math.max(0, Number(beat.frameTime) || 0), cameraOverride: typeof beat.cameraOverride === 'string' ? beat.cameraOverride : '',
      replacements: beat.replacements || {}, sourceMode: beat.sourceMode || (beat.branchFromBeatId ? 'beat' : index ? 'previous' : 'original'), sourceBeatId: beat.sourceBeatId || beat.branchFromBeatId,
    }))
    const defaults = defaultContinuity()
    const continuity = { ...defaults, ...(raw.version === 1 ? raw.beats[0] : {}), ...raw.continuity }
    return {
      ...emptyScript(), ...raw, version: 2, videoName: typeof raw.videoName === 'string' ? raw.videoName : '',
      mode: raw.mode === 'reference' ? 'reference' : 'text', method: ['motion', 'last', 'frame'].includes(raw.method) ? raw.method : 'last',
      continuity: { dialogueMode: ['inherit', 'none', 'allow'].includes(continuity.dialogueMode) ? continuity.dialogueMode : defaults.dialogueMode, contextFrames: Math.max(1, Math.min(39, Number(continuity.contextFrames) || 22)), blendFrames: Math.max(0, Math.min(16, Number(continuity.blendFrames) || 0)), carryAudio: continuity.carryAudio !== false },
      beats: beats.length ? normalizeContinuationSources(beats) : [newBeat()],
      acceptedJobIds: raw.version === 2 && raw.acceptedJobIds && typeof raw.acceptedJobIds === 'object' ? raw.acceptedJobIds : {},
      acceptedQualityIds: raw.version === 2 && raw.acceptedQualityIds && typeof raw.acceptedQualityIds === 'object' ? raw.acceptedQualityIds : {},
    }
  } catch { return emptyScript() }
}

export function readCreateQualitySelections(): ContinueScript['acceptedQualityIds'] {
  try {
    const value = JSON.parse(localStorage.getItem('oyama.h3.quality-selection.v1') || '{}')
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {}
  } catch { return {} }
}

export function parentBeatId(script: ContinueScript, beat: ContinueBeat) {
  if (beat.sourceMode === 'original') return undefined
  return beat.sourceMode === 'beat' ? beat.sourceBeatId : script.beats[script.beats.findIndex(item => item.id === beat.id) - 1]?.id
}

export function takeSignature(script: ContinueScript, beat: ContinueBeat, source?: GenerationJob) {
  const method = script.method === 'motion' && !source?.latentFile ? 'last' : script.method
  return continuationBeatSignature(beat, script.videoName, `${script.mode}:${method}`, script.continuity)
}

function sameSignature(stored: string | undefined, expected: string) {
  if (stored === expected) return true
  try {
    const old = JSON.parse(stored || 'null')
    if (!old) return false
    const wanted = JSON.parse(expected)
    delete old.name; delete old.videoName; delete wanted.name; delete wanted.videoName
    return JSON.stringify(old) === JSON.stringify(wanted)
  } catch { return false }
}

/** Resolve in script order so a stale parent can never authorize a child. */
export function acceptedBeatJobs(script: ContinueScript, jobs: GenerationJob[]) {
  const accepted = new Map<string, GenerationJob | undefined>()
  for (const beat of script.beats) {
    const parent = parentBeatId(script, beat)
    const source = parent ? accepted.get(parent) : jobs.find(job => job.id === script.sourceJobId)
    const sourceId = parent ? source?.id : script.sourceJobId ?? script.externalSource?.path
    const take = jobs.find(job => job.id === script.acceptedJobIds[beat.id])
    accepted.set(beat.id, sourceId && take?.status === 'completed' && take.outputUrl && !take.refinement && take.continuation?.scriptId === script.id && take.continuation.beatId === beat.id && take.continuation.sourceJobId === sourceId && sameSignature(take.continuation.beatSignature, takeSignature(script, beat, source)) ? take : undefined)
  }
  return accepted
}

export function reviewableTake(script: ContinueScript, beat: ContinueBeat, job: GenerationJob, accepted: Map<string, GenerationJob | undefined>, jobs: GenerationJob[]) {
  const parent = parentBeatId(script, beat)
  const source = parent ? accepted.get(parent) : jobs.find(item => item.id === script.sourceJobId)
  const sourceId = parent ? source?.id : script.sourceJobId ?? script.externalSource?.path
  return Boolean(sourceId && job.status === 'completed' && job.outputUrl && !job.refinement && job.continuation?.scriptId === script.id && job.continuation.beatId === beat.id && job.continuation.sourceJobId === sourceId && sameSignature(job.continuation.beatSignature, takeSignature(script, beat, source)))
}

export function selectedBranch(script: ContinueScript) {
  const endpoint = script.beats.find(beat => beat.id === script.selectedEndpointId) ?? script.beats.at(-1)
  return endpoint ? continuationLineage(script, endpoint) : []
}

export function branchTimeline(script: ContinueScript, accepted: Map<string, GenerationJob | undefined>, sourceDuration: number) {
  const clips = [{ id: 'source', start: 0, end: sourceDuration, estimated: false }]
  let end = sourceDuration
  for (const beat of selectedBranch(script)) {
    const timing = accepted.get(beat.id)?.assemblyTiming
    const cut = timing?.throughTime === undefined ? end : Math.min(end, timing.throughTime)
    for (const clip of clips) { clip.end = Math.min(clip.end, cut); clip.start = Math.min(clip.start, clip.end) }
    const blend = timing?.hardCut || beat.continuityBreak ? 0 : (timing?.blendFrames ?? script.continuity.blendFrames) / 24
    const start = Math.max(0, cut - blend)
    end = start + (timing?.segmentDuration ?? beat.duration)
    clips.push({ id: beat.id, start, end, estimated: !timing })
  }
  return clips
}

export function acceptedQuality(script: ContinueScript, parent: GenerationJob, target: 'refine' | 'h3', jobs: GenerationJob[]) {
  const id = script.acceptedQualityIds[parent.id]?.[target]
  return jobs.find(job => job.id === id && job.status === 'completed' && job.outputUrl && job.refinement?.parentJobId === parent.id && job.refinement.target === target)
}
