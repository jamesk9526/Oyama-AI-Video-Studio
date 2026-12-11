import { useEffect, useRef } from 'react'
import type { PromptHandoff } from './workspaceNavigation'

export function usePromptHandoff(target: PromptHandoff['target'], handoff: PromptHandoff | null | undefined, apply: (prompt: string) => void, consumed?: (id: string) => void) {
  const applied = useRef<string>()
  useEffect(() => {
    if (!handoff || handoff.target !== target || applied.current === handoff.id) return
    applied.current = handoff.id
    apply(handoff.prompt)
    consumed?.(handoff.id)
  }, [target, handoff, apply, consumed])
}
