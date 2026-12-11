import type { View } from '../types'

export type MusicEngine = 'acestep' | 'music3'
export type PromptHandoff = { id: string; target: 'ltx25' | 'zimage' | 'acestep'; prompt: string }
export type WorkspaceTask = 'plan' | 'video' | 'images' | 'audio' | 'assets' | 'library' | 'edit'
export const workspaceTasks: Array<{ id: WorkspaceTask; label: string; view: View }> = [
  { id: 'plan', label: 'Plan', view: 'scratchpad' }, { id: 'video', label: 'Video', view: 'create' },
  { id: 'images', label: 'Images', view: 'zimage' }, { id: 'audio', label: 'Audio', view: 'music' },
  { id: 'assets', label: 'Assets', view: 'characters' }, { id: 'library', label: 'Library', view: 'library' },
  { id: 'edit', label: 'Edit', view: 'movie' },
]
export function workspaceTask(view: View) {
  const task: WorkspaceTask | undefined = view === 'scratchpad' ? 'plan' : ['create', 'continue', 'ltx25', 'ltxripple'].includes(view) ? 'video' : ['zimage', 'photoedit'].includes(view) ? 'images' : view === 'music' ? 'audio' : ['characters', 'hair', 'wardrobes', 'accessories', 'locations', 'referenceprep'].includes(view) ? 'assets' : view === 'library' ? 'library' : ['movie', 'clipmaster'].includes(view) ? 'edit' : undefined
  return workspaceTasks.find(item => item.id === task)
}
export type WorkspaceDestination = { view: View; engine?: MusicEngine; label: string; description: string; group: string }

export const workspaceDestinations: WorkspaceDestination[] = [
  { view: 'scratchpad', label: 'Scratchpad', description: 'Plan a scene and develop prompts before generating.', group: 'Create' },
  { view: 'create', label: 'Video · MiniMax H3', description: 'Generate video from text, images, or references. T2V, I2V, Ref2VA.', group: 'Create' },
  { view: 'continue', label: 'Continue video', description: 'Extend an existing video with the next scene or beat.', group: 'Create' },
  { view: 'ltx25', label: 'Video · LTX 2.5', description: 'Generate video with the LTX engine.', group: 'Create' },
  { view: 'ltxripple', label: 'LTX Ripple', description: 'First Frame All Frames: propagate a first-frame edit through source video.', group: 'Create' },
  { view: 'photoedit', label: 'Photo Edit · FireRed', description: 'Edit a photo with a written instruction and send it to Ripple.', group: 'Create' },
  { view: 'zimage', label: 'Create image', description: 'Generate still images with Z-Image.', group: 'Create' },
  { view: 'music', engine: 'acestep', label: 'Music · ACE-Step', description: 'Compose music and vocals from lyrics and style.', group: 'Create' },
  { view: 'music', engine: 'music3', label: 'Music · Music 3', description: 'Generate songs with MiniMax Music 3.', group: 'Create' },
  { view: 'referenceprep', label: 'Reference Prep', description: 'Crop images and remove backgrounds for references.', group: 'Prepare assets' },
  { view: 'characters', label: 'Characters', description: 'Build reusable character identities and reference sets.', group: 'Prepare assets' },
  { view: 'hair', label: 'Hair', description: 'Create reusable hairstyles for characters.', group: 'Prepare assets' },
  { view: 'wardrobes', label: 'Wardrobe', description: 'Prepare clothing and outfit references.', group: 'Prepare assets' },
  { view: 'accessories', label: 'Accessories', description: 'Prepare props and accessories.', group: 'Prepare assets' },
  { view: 'locations', label: 'Locations', description: 'Build reusable scene and environment references.', group: 'Prepare assets' },
  { view: 'queue', label: 'Queue', description: 'Follow generation progress, stop jobs, and review errors.', group: 'Review & edit' },
  { view: 'library', label: 'Video library', description: 'Review finished videos and reference stills; bookmark frames.', group: 'Review & edit' },
  { view: 'movie', label: 'Movie editor', description: 'Assemble clips and audio on a timeline. Oyama AI Movie.', group: 'Review & edit' },
  { view: 'clipmaster', label: 'Clip Master', description: 'Trim, inspect, and refine individual clips.', group: 'Review & edit' },
  { view: 'settings', label: 'Settings', description: 'Connect ComfyUI, configure models, and troubleshoot setup.', group: 'Setup' },
]

const toolOrder: Record<WorkspaceTask, Array<{ view: View; engine?: MusicEngine }>> = {
  plan: [{ view: 'scratchpad' }],
  video: [{ view: 'create' }, { view: 'continue' }, { view: 'ltx25' }, { view: 'ltxripple' }],
  images: [{ view: 'zimage' }, { view: 'photoedit' }],
  audio: [{ view: 'music', engine: 'acestep' }, { view: 'music', engine: 'music3' }],
  assets: [{ view: 'referenceprep' }, { view: 'characters' }, { view: 'hair' }, { view: 'wardrobes' }, { view: 'accessories' }, { view: 'locations' }],
  library: [{ view: 'library' }],
  edit: [{ view: 'movie' }, { view: 'clipmaster' }],
}

const shortToolLabels: Partial<Record<View, string>> = {
  create: 'H3 Video', continue: 'Continue', ltx25: 'LTX 2.5', ltxripple: 'Ripple',
  zimage: 'Create Image', photoedit: 'Photo Edit', referenceprep: 'Reference Prep',
  movie: 'Movie Editor', library: 'Library', scratchpad: 'Scratchpad',
}

export function workspaceTools(view: View): Array<WorkspaceDestination & { tabLabel: string }> {
  const task = workspaceTask(view)
  const keys = task ? toolOrder[task.id] : [{ view }]
  return keys.map(key => {
    const destination = workspaceDestinations.find(item => item.view === key.view && item.engine === key.engine)
    if (!destination) throw new Error(`Missing workspace destination: ${key.view}`)
    return { ...destination, tabLabel: shortToolLabels[destination.view] ?? destination.label.replace(/^(?:Music|Video) · /, '') }
  })
}

export function workspaceLabel(view: View, engine: MusicEngine = 'acestep'): string {
  return workspaceDestinations.find(item => item.view === view && (!item.engine || item.engine === engine))?.label ?? view
}

export function findWorkspaces(query: string): WorkspaceDestination[] {
  const normalized = query.toLowerCase().trim().replace(/\s+/g, ' ')
  const terms = normalized.split(' ').filter(Boolean)
  const rank = (item: WorkspaceDestination) => {
    const label = item.label.toLowerCase()
    return label === normalized ? 0 : label.startsWith(normalized) ? 1 : terms.every(term => label.includes(term)) ? 2 : 3
  }
  return workspaceDestinations
    .filter(item => terms.every(term => `${item.label} ${item.description} ${item.group}`.toLowerCase().includes(term)))
    .sort((a, b) => rank(a) - rank(b))
}

export type WorkspaceProjectScope = 'create' | 'ltx25' | 'ltxripple' | 'zimage' | 'music' | 'music3'
export function workspaceProjectScope(view: View, engine: MusicEngine = 'acestep'): WorkspaceProjectScope | null {
  if (view === 'music') return engine === 'music3' ? 'music3' : 'music'
  return view === 'create' || view === 'ltx25' || view === 'ltxripple' || view === 'zimage' ? view : null
}
export function workspaceProjectLabel(scope: WorkspaceProjectScope): string {
  return scope === 'music3' ? 'Music · Music 3' : workspaceLabel(scope, 'acestep')
}
export function workspaceStorageKey(scope: Exclude<WorkspaceProjectScope, 'create'>): string {
  return { ltx25: 'ltx25.workspace', ltxripple: 'ltx-ripple.workspace.v1', zimage: 'minimax.zimage-workspace', music: 'acestep.workspace', music3: 'minimax.music3-workspace' }[scope]
}
