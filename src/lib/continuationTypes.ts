import type { GenerationJob, MediaFile } from '../types'

export type ContinueMethod = 'motion' | 'last' | 'frame'
export type ContinueMode = 'text' | 'reference'
export type QualityTarget = 'native' | 'refine' | 'h3'
export type ContinuationSettings = { dialogueMode: 'inherit' | 'none' | 'allow'; contextFrames: number; blendFrames: number; carryAudio: boolean }
export type ContinueBeat = {
  id: string; name: string; prompt: string; duration: number; frameTime: number; cameraOverride: string
  seed?: number; shotSize?: string; cameraAngle?: string; cameraMovement?: string; continuityBreak: boolean
  replacements: Partial<Record<'character' | 'wardrobe' | 'location' | 'prop', MediaFile>>
  replacementOwnerIds?: Partial<Record<'character' | 'wardrobe', string>>
  sourceMode?: 'previous' | 'original' | 'beat'; sourceBeatId?: string
}
export type ContinueScript = {
  version: 2; id: string; videoName: string; mode: ContinueMode; method: ContinueMethod; continuity: ContinuationSettings
  sourceJobId?: string; externalSource?: MediaFile; sourcePromptDrafts?: Record<string, string>; beats: ContinueBeat[]
  acceptedJobIds: Record<string, string>; selectedEndpointId?: string
  acceptedQualityIds: Record<string, Partial<Record<'refine' | 'h3', string>>>
  deliveryTarget?: QualityTarget; assembly?: { key: string; path: string; url: string; duration: number }
}
export type H3RefinementRequest = { target: 'refine' | 'h3'; steps: number; denoise: number }
export type ContinuationAssemblyClip = { source: string; duration: number; throughTime?: number; blendFrames: number; hardCut: boolean }
export type ContinuationAssemblyRequest = { clips: ContinuationAssemblyClip[]; width: number; height: number; name: string }
export type H3ReviewCallbacks = {
  onRefine(job: GenerationJob, request: H3RefinementRequest): Promise<string>
  refinementReason(job: GenerationJob, target: 'refine' | 'h3'): string
}
