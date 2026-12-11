import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, LayoutGrid } from 'lucide-react'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from './ui'
import { workspaceTask, workspaceTools, type MusicEngine } from '../lib/workspaceNavigation'
import type { View } from '../types'
import './workspace-tool-bar.css'

interface WorkspaceToolBarProps {
  view: View
  engine: MusicEngine
  onNavigate(view: View, engine?: MusicEngine): void
  onBrowse(): void
}

const toolKey = (view: View, engine?: MusicEngine) => `${view}:${engine ?? ''}`

export function WorkspaceToolBar({ view, engine, onNavigate, onBrowse }: WorkspaceToolBarProps) {
  const tools = useMemo(() => workspaceTools(view), [view])
  const activeKey = toolKey(view, view === 'music' ? engine : undefined)
  const rootRef = useRef<HTMLDivElement>(null)
  const headingRef = useRef<HTMLSpanElement>(null)
  const browseRef = useRef<HTMLButtonElement>(null)
  const measureRef = useRef<HTMLDivElement>(null)
  const [visibleKeys, setVisibleKeys] = useState<string[]>([])
  const spaceName = workspaceTask(view)?.label ?? (view === 'queue' ? 'Queue' : 'Settings')

  useLayoutEffect(() => {
    const update = () => {
      const root = rootRef.current
      const measure = measureRef.current
      if (!root || !measure) return
      const widths = Array.from(measure.children, child => child.getBoundingClientRect().width)
      const available = root.clientWidth - (headingRef.current?.offsetWidth ?? 0) - (browseRef.current?.offsetWidth ?? 0) - 32
      const keys = tools.map(item => toolKey(item.view, item.engine))
      const allWidth = widths.slice(0, tools.length).reduce((sum, width) => sum + width + 6, 0)
      if (allWidth <= available) {
        setVisibleKeys(current => current.join('|') === keys.join('|') ? current : keys)
        return
      }
      const budget = available - (widths[tools.length] ?? 82) - 8
      const selected = new Set<string>()
      const activeIndex = Math.max(0, keys.indexOf(activeKey))
      selected.add(keys[activeIndex])
      let used = widths[activeIndex] + 6
      keys.forEach((key, index) => {
        if (selected.has(key) || used + widths[index] + 6 > budget) return
        selected.add(key)
        used += widths[index] + 6
      })
      const next = keys.filter(key => selected.has(key))
      setVisibleKeys(current => current.join('|') === next.join('|') ? current : next)
    }
    update()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update)
    if (rootRef.current) observer?.observe(rootRef.current)
    window.addEventListener('resize', update)
    return () => { observer?.disconnect(); window.removeEventListener('resize', update) }
  }, [tools, activeKey])

  const visible = new Set(visibleKeys.length ? visibleKeys : tools.map(item => toolKey(item.view, item.engine)))
  const overflow = tools.filter(item => !visible.has(toolKey(item.view, item.engine)))

  return <div className="workspace-tool-bar" ref={rootRef}>
    <span className="workspace-tool-space" ref={headingRef}>{spaceName}<small>tools</small></span>
    <nav className="workspace-tool-tabs" aria-label={`${spaceName} tools`}>
      {tools.filter(item => visible.has(toolKey(item.view, item.engine))).map(item => <button
        key={toolKey(item.view, item.engine)} type="button" className={`workspace-tool-tab ${toolKey(item.view, item.engine) === activeKey ? 'active' : ''}`}
        aria-current={toolKey(item.view, item.engine) === activeKey ? 'page' : undefined}
        title={item.description} onClick={() => onNavigate(item.view, item.engine)}>{item.tabLabel}</button>)}
    </nav>
    {overflow.length > 0 && <DropdownMenu><DropdownMenuTrigger asChild><button type="button" className="workspace-tool-more" aria-label={`More ${spaceName.toLowerCase()} tools`}>More <ChevronDown size={14} /></button></DropdownMenuTrigger>
      <DropdownMenuContent className="workspace-tool-menu" align="end" sideOffset={6}>
        {overflow.map(item => <DropdownMenuItem key={toolKey(item.view, item.engine)} onSelect={() => onNavigate(item.view, item.engine)}><span><strong>{item.tabLabel}</strong><small>{item.description}</small></span>{toolKey(item.view, item.engine) === activeKey && <Check size={15} />}</DropdownMenuItem>)}
      </DropdownMenuContent>
    </DropdownMenu>}
    <button ref={browseRef} type="button" className="workspace-tool-all" data-workspace-trigger onClick={onBrowse} aria-haspopup="dialog" title="Browse all studio tools (Ctrl+K)"><LayoutGrid size={15} /><span>All tools</span></button>
    <div className="workspace-tool-measure" ref={measureRef} aria-hidden="true">{tools.map(item => <span key={toolKey(item.view, item.engine)} className="workspace-tool-tab">{item.tabLabel}</span>)}<span className="workspace-tool-more">More <ChevronDown size={14} /></span></div>
  </div>
}
