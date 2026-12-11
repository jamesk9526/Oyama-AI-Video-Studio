import type { GenerationJob, UploadedFile } from '../types'
import type { H3RefinementRequest } from './continuationTypes'
import { frameCount, uploadedName, type ComfyPrompt } from './workflow'

export function refinementDataReason(job: GenerationJob) {
  if (job.status !== 'completed') return 'Wait for this take to finish.'
  const snapshot = job.h3Snapshot
  if (!job.latentFile || snapshot?.version !== 1 || !snapshot.options || !snapshot.graph?.['12']?.inputs || !snapshot.graph?.['16']?.inputs || !snapshot.uploads || ![snapshot.options.referenceImages, snapshot.options.referenceVideos, snapshot.options.referenceAudios, snapshot.uploads.images, snapshot.uploads.videos, snapshot.uploads.audios].every(Array.isArray) || !Number.isFinite(snapshot.latentWidth) || !Number.isFinite(snapshot.latentHeight)) return 'This clip has no compatible saved H3 latent and generation snapshot. Generate a new version to enable refinement.'
  if (job.refinement) return 'Select the original accepted take to create another quality version.'
  if (job.continuation && (!job.assemblyTiming || !job.segmentOutputUrl)) return 'This older beat has no saved segment timing. Generate a new version.'
  return ''
}

/** Rebuild conditioning from the take, then retain only the refinement output's dependencies. */
export function buildH3RefinementWorkflow(job: GenerationJob, request: H3RefinementRequest, uploads: NonNullable<GenerationJob['h3Snapshot']>['uploads'], deliveredVideo: UploadedFile, prefix: string, upscaleModel: string): ComfyPrompt {
  const reason = refinementDataReason(job)
  if (reason) throw new Error(reason)
  if (!Number.isInteger(request.steps) || request.steps < 1 || request.steps > 30 || !Number.isFinite(request.denoise) || request.denoise <= 0 || request.denoise >= 1) throw new Error('Use 1–30 refinement steps and a strength above 0 and below 1.')
  const snapshot = job.h3Snapshot!
  const graph = JSON.parse(JSON.stringify(snapshot.graph)) as ComfyPrompt
  const names = new Map<string, string>()
  const pair = (old: UploadedFile | undefined, fresh: UploadedFile | undefined) => { if (old && fresh) names.set(uploadedName(old), uploadedName(fresh)) }
  pair(snapshot.uploads.first, uploads.first); pair(snapshot.uploads.last, uploads.last)
  for (const kind of ['images', 'videos', 'audios'] as const) snapshot.uploads[kind].forEach((old, index) => pair(old, uploads[kind][index]))
  for (const node of Object.values(graph)) {
    const field = node.class_type === 'LoadImage' ? 'image' : node.class_type === 'LoadVideo' ? 'file' : node.class_type === 'LoadAudio' ? 'audio' : undefined
    if (field && typeof node.inputs[field] === 'string' && names.has(node.inputs[field])) node.inputs[field] = names.get(node.inputs[field])!
  }
  graph['15'] = { class_type: 'MiniMaxH3LoadLatent', inputs: { latent_path: job.latentPath ?? job.latentFile!, clip_index: 0 } }
  graph['110'] = { class_type: 'BasicScheduler', inputs: { model: graph['12'].inputs.model, scheduler: graph['14']?.inputs.scheduler ?? snapshot.options.scheduler, steps: request.steps, denoise: request.denoise } }
  if (request.target === 'h3') {
    if (!upscaleModel) throw new Error('Install an H3 learned 3D upscale checkpoint.')
    graph['111'] = { class_type: 'MinimaxH3LatentUpscaler3DRefineHandoff', inputs: {
      latent: ['15', 0], noise: ['11', 0], sampler: ['13', 0], sigmas: ['110', 0], model: graph['12'].inputs.model,
      positive: graph['12'].inputs.conditioning, model_name: upscaleModel, mode: 'scale by multiplier', scale: 2,
      width: snapshot.latentWidth * 2, height: snapshot.latentHeight * 2, megapixels: snapshot.latentWidth * snapshot.latentHeight * 4 / 1_000_000,
      align: 32, keep_proportion: true, lock_audio: true, cfg: 1, device: 'cuda', precision: 'fp16', offload_after_upscale: true,
    } }
  } else {
    graph['111'] = { class_type: 'SamplerCustomAdvanced', inputs: { noise: ['11', 0], guider: ['12', 0], sampler: ['13', 0], sigmas: ['110', 0], latent_image: ['15', 0] } }
  }
  graph['16'] = { class_type: 'VAEDecode', inputs: { samples: ['111', 0], vae: graph['16'].inputs.vae } }
  graph['195'] = { class_type: 'LoadVideo', inputs: { file: uploadedName(deliveredVideo) } }
  graph['196'] = { class_type: 'GetVideoComponents', inputs: { video: ['195', 0] } }
  const trim = job.assemblyTiming?.trimFrames ?? 0
  graph['197'] = { class_type: 'ImageFromBatch', inputs: { image: ['16', 0], batch_index: trim, length: frameCount(snapshot.options.duration) - trim } }
  graph['18'] = { class_type: 'CreateVideo', inputs: { images: ['197', 0], audio: ['196', 1], fps: 24, bit_depth: 8, color_space: 'sRGB' } }
  graph['19'] = { class_type: 'SaveVideo', inputs: { video: ['18', 0], filename_prefix: prefix, format: 'auto', 'format.codec': 'auto' } }
  const reachable = new Set<string>()
  const visit = (id: string) => {
    if (reachable.has(id)) return
    if (!graph[id]) throw new Error(`Missing saved workflow dependency ${id}. Generate a new version.`)
    reachable.add(id)
    for (const value of Object.values(graph[id].inputs)) if (Array.isArray(value)) visit(value[0])
  }
  visit('19')
  return Object.fromEntries(Object.entries(graph).filter(([id]) => reachable.has(id)))
}
