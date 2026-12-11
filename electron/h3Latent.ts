import { open } from 'node:fs/promises'
import { isAbsolute, relative, resolve } from 'node:path'

export async function validateH3Latent(source: string, outputDirectory: string, width: number, height: number): Promise<string> {
  if (typeof source !== 'string' || !source.endsWith('.safetensors')) throw new Error('Select a saved H3 safetensors latent.')
  const path = isAbsolute(source) ? source : resolve(outputDirectory, source)
  if (!isAbsolute(source) && relative(resolve(outputDirectory), path).startsWith('..')) throw new Error('The saved latent path is outside the output directory.')
  const file = await open(path, 'r')
  try {
    const size = (await file.stat()).size
    const prefix = Buffer.alloc(8)
    if ((await file.read(prefix, 0, 8, 0)).bytesRead !== 8) throw new Error('The saved H3 latent is incomplete.')
    const length = Number(prefix.readBigUInt64LE())
    if (!Number.isSafeInteger(length) || length <= 0 || length > 10_000_000 || length + 8 >= size) throw new Error('The saved H3 latent has an invalid header.')
    const header = Buffer.alloc(length)
    if ((await file.read(header, 0, length, 8)).bytesRead !== length) throw new Error('The saved H3 latent header is incomplete.')
    const tensors = JSON.parse(header.toString('utf8')) as Record<string, { shape?: number[]; data_offsets?: number[]; dtype?: string }>
    const video = Object.values(tensors).find(tensor => Array.isArray(tensor?.shape) && tensor.shape.length === 5 && tensor.shape[1] === 24)
    if (!video?.shape || video.shape[3] !== height / 16 || video.shape[4] !== width / 16) throw new Error('The saved H3 latent does not match this take’s canvas. Restore the matching latent or generate a new take.')
    if (!Object.values(tensors).some(tensor => Array.isArray(tensor?.shape) && tensor.shape.length === 3)) throw new Error('The saved latent has no matching H3 audio stream. Generate a new take with AV latent capture.')
    const bytes: Record<string, number> = { F64: 8, F32: 4, F16: 2, BF16: 2, I64: 8, I32: 4, I16: 2, I8: 1, U8: 1, BOOL: 1 }
    for (const tensor of Object.values(tensors)) {
      if (tensor?.shape && (!Array.isArray(tensor.data_offsets) || tensor.data_offsets.length !== 2 || tensor.data_offsets[0] < 0 || tensor.data_offsets[1] < tensor.data_offsets[0] || tensor.data_offsets[1] + length + 8 > size)) throw new Error('The saved H3 latent contains incomplete tensor data.')
      if (tensor?.shape && (!tensor.shape.every(value => Number.isSafeInteger(value) && value > 0) || !bytes[tensor.dtype ?? ''] || tensor.shape.reduce((product, value) => product * value, bytes[tensor.dtype!]) !== tensor.data_offsets![1] - tensor.data_offsets![0])) throw new Error('The saved H3 latent has invalid tensor dimensions or precision.')
    }
    return path
  } finally { await file.close() }
}
