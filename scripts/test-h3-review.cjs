const assert = require('node:assert/strict')
const { load } = require('./test-ts-loader.cjs')
const { readContinuationScript, newBeat, acceptedBeatJobs, takeSignature, reviewableTake, selectedBranch, branchTimeline, acceptedQuality } = load('src/lib/continuationReview.ts')
const { buildMiniMaxWorkflow } = load('src/lib/workflow.ts')
const { buildH3RefinementWorkflow, refinementDataReason } = load('src/lib/h3Refinement.ts')
const { assemblyFilter, validateAssembly } = load('electron/continuationMedia.ts')
const root = { id: 'root', status: 'completed', outputUrl: 'root.mp4' }
const one = { ...newBeat(), id: 'one', prompt: 'Walk forward' }
const two = { ...newBeat(), id: 'two', sourceMode: 'previous', prompt: 'Turn left' }
const three = { ...newBeat(), id: 'three', sourceMode: 'previous', prompt: 'Open door' }
const script = readContinuationScript(JSON.stringify({ version: 1, id: 'script', videoName: 'Morning', method: 'last', beats: [one, two, three], sourceJobId: 'root' }))
assert.equal(script.version, 2)
assert.deepEqual(Object.keys(script.acceptedJobIds), [], 'Legacy completions require explicit acceptance')
const take = (beat, id, parent) => ({ id, status: 'completed', outputUrl: `${id}.mp4`, continuation: { scriptId: script.id, beatId: beat.id, sourceJobId: parent.id, beatSignature: takeSignature(script, beat, parent) } })
const a = take(one, 'a', root), b = take(two, 'b', a), c = take(three, 'c', b)
const jobs = [root, a, b, c]
assert.equal(acceptedBeatJobs(script, jobs).get('one'), undefined)
assert.equal(reviewableTake(script, one, a, acceptedBeatJobs(script, jobs), jobs), true)
assert.equal(reviewableTake(script, two, b, acceptedBeatJobs(script, jobs), jobs), false, 'Unaccepted parents block their children')
script.acceptedJobIds = { one: 'a', two: 'b', three: 'c' }
assert.equal(acceptedBeatJobs(script, jobs).get('three').id, 'c')
assert.equal(acceptedBeatJobs(readContinuationScript(JSON.stringify(script)), jobs).get('three').id, 'c', 'Acceptance survives restart')
const alternate = take(one, 'alternate', root)
script.acceptedJobIds.one = alternate.id
const stale = acceptedBeatJobs(script, [...jobs, alternate])
assert.equal(stale.get('one').id, alternate.id)
assert.equal(stale.get('two'), undefined)
assert.equal(stale.get('three'), undefined, 'Staleness propagates transitively')
script.acceptedJobIds.one = 'a'
script.beats[0].name = 'Renamed beat'
script.videoName = 'Renamed sequence'
assert.equal(acceptedBeatJobs(script, jobs).get('three').id, 'c', 'Display labels do not stale accepted takes')
one.prompt = 'Run forward'
script.beats[0] = one
assert.equal(acceptedBeatJobs(script, jobs).get('one'), undefined, 'Creative edits invalidate acceptance')
script.selectedEndpointId = 'two'
assert.deepEqual(Array.from(selectedBranch(script), beat => beat.id), ['one', 'two'], 'Endpoint explicitly controls branch')
const quality = { ...a, id: 'q', refinement: { parentJobId: 'a', target: 'refine' } }
script.acceptedQualityIds.a = { refine: 'q' }
assert.equal(acceptedQuality(script, a, 'refine', [quality]).id, 'q')
assert.equal(acceptedQuality(script, alternate, 'refine', [quality]), undefined)
const models = { fl2va: 'fl', ref2va: 'ref', textEncoder: 'clip', videoVae: 'video', audioVae: 'audio' }
const options = { mode: 'text', prompt: 'Walk forward', width: 768, height: 768, duration: 5, seed: 42, steps: 30, turbo: 'off', sampler: 'res_multistep', scheduler: 'simple', refImageSize: 'match', filenamePrefix: 'test', referenceImages: [], referenceVideos: [], referenceAudios: [] }
const uploads = { images: [], videos: [], audios: [] }
const snapshot = { version: 1, options, models, uploads, graph: buildMiniMaxWorkflow(options, models, uploads), latentWidth: 768, latentHeight: 768 }
const parent = { ...a, latentFile: 'saved.safetensors', segmentOutputUrl: 'segment.mp4', assemblyTiming: { trimFrames: 22 }, h3Snapshot: snapshot }
for (const target of ['refine', 'h3']) {
  const graph = buildH3RefinementWorkflow(parent, { target, steps: 6, denoise: .35 }, uploads, { name: 'delivered.mp4' }, 'quality/output', 'learned.safetensors')
  assert.equal(graph['15'].class_type, 'MiniMaxH3LoadLatent', 'Never rerun the first pass')
  assert.equal(graph['14'], undefined)
  assert.equal(Object.values(graph).filter(node => /SamplerCustomAdvanced|RefineHandoff/.test(node.class_type)).length, 1)
  assert.deepEqual(Array.from(graph['18'].inputs.audio), ['196', 1], 'Reuse delivered source audio')
  assert.equal(graph['197'].inputs.batch_index, 22, 'Trim raw overlap exactly once')
  if (target === 'h3') assert.equal(graph['111'].inputs.lock_audio, true)
}
assert.match(refinementDataReason(a), /no compatible/)
assert.throws(() => buildH3RefinementWorkflow(parent, { target: 'refine', steps: 3, denoise: 1 }, uploads, { name: 'source.mp4' }, 'out', ''), /below 1/)
const timeline = branchTimeline(script, new Map([['one', { assemblyTiming: { segmentDuration: 5, blendFrames: 0 } }], ['two', { assemblyTiming: { segmentDuration: 5, throughTime: 3, blendFrames: 6 } }]]), 5)
assert.equal(timeline[0].end, 3)
assert.equal(timeline[1].start, 3)
assert.equal(timeline[1].end, 3, 'Chosen frame truncates the prior beat')
assert.equal(timeline[2].start, 2.75)
assert.equal(timeline[2].end, 7.75)
const { retainedGenerationJobs } = load('src/lib/jobPersistence.ts')
assert.equal(retainedGenerationJobs([...Array.from({ length: 101 }, (_, id) => ({ id: String(id) })), a, quality]).length, 102, 'Referenced H3 history survives the ordinary history cap')
const seam = assemblyFilter(10, { source: 'clip.mp4', duration: 5, throughTime: 7, blendFrames: 6, hardCut: false })
assert.equal(seam.duration, 11.75)
assert.match(seam.filter, /offset=6.75/)
assert.match(seam.filter, /acrossfade/)
assert.equal(assemblyFilter(10, { source: 'clip.mp4', duration: 5, blendFrames: 6, hardCut: true }).duration, 15)
assert.throws(() => validateAssembly({ clips: [{ source: 'x', duration: NaN, blendFrames: 0 }], width: 768, height: 768 }), /invalid media timing/)
assert.throws(() => assemblyFilter(1, { duration: 5, throughTime: .1, blendFrames: 16 }), /too short/)
console.log('PASS: H3 take acceptance, stale descendants, restart, selected branches, latent-only refinement, source audio, and assembly seams')
