export type AssemblyClip = { source: string; duration: number; throughTime?: number; blendFrames: number; hardCut: boolean }
export type AssemblyRequest = { clips: AssemblyClip[]; width: number; height: number; name: string }

export function validateAssembly(request: AssemblyRequest) {
  if (!request || !Array.isArray(request.clips) || !request.clips.length || request.clips.length > 100) throw new Error('Choose an accepted branch with 1–100 clips.')
  if (![request.width, request.height].every(value => Number.isInteger(value) && value >= 32 && value <= 8192 && value % 2 === 0)) throw new Error('The export canvas must use even dimensions between 32 and 8192.')
  for (const clip of request.clips) {
    if (!clip || typeof clip.source !== 'string' || !clip.source || !Number.isFinite(clip.duration) || clip.duration <= 0 || clip.duration > 86400 || !Number.isInteger(clip.blendFrames) || clip.blendFrames < 0 || clip.blendFrames > 16 || (clip.throughTime !== undefined && (!Number.isFinite(clip.throughTime) || clip.throughTime <= 0))) throw new Error('An export clip has invalid media timing. Select or regenerate its take.')
  }
}

export function assemblyFilter(previousDuration: number, clip: AssemblyClip) {
  const retained = clip.throughTime === undefined ? previousDuration : Math.min(previousDuration, clip.throughTime)
  const blend = clip.hardCut ? 0 : clip.blendFrames / 24
  if (retained <= blend || clip.duration <= blend) throw new Error('The chosen frame or clip is too short for this seam blend.')
  const head = `[0:v]trim=duration=${retained},setpts=PTS-STARTPTS,fps=24,settb=AVTB[v0];[1:v]setpts=PTS-STARTPTS,fps=24,settb=AVTB[v1];[0:a]atrim=duration=${retained},asetpts=PTS-STARTPTS[a0];`
  return {
    filter: head + (blend ? `[v0][v1]xfade=transition=fade:duration=${blend}:offset=${retained - blend}[v];[a0][1:a]acrossfade=d=${blend}:c1=tri:c2=tri[a]` : '[v0][a0][v1][1:a]concat=n=2:v=1:a=1[v][a]'),
    duration: retained + clip.duration - blend,
  }
}
