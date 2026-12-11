import { Clapperboard, FileText, Film, HardDrive, Image as ImageIcon, Library, ListVideo, Music2, PanelLeftClose, Search, Settings, Users, type LucideIcon } from 'lucide-react'
import { workspaceTask, workspaceTasks, type WorkspaceTask } from '../lib/workspaceNavigation'
import type { View } from '../types'

type MusicEngine = 'acestep' | 'music3'
const taskIcons: Record<WorkspaceTask, LucideIcon> = { plan: FileText, video: Film, images: ImageIcon, audio: Music2, assets: Users, library: Library, edit: Clapperboard }

interface WorkspaceSidebarProps {
  view: View
  musicEngine: MusicEngine
  open: boolean
  connected: boolean
  modelReady: boolean
  modelCount: number
  pendingCount: number
  projectName: string
  workspaceName: string
  onToggle(): void
  onClose(): void
  onBrowse(): void
  onNavigate(view: View, engine?: MusicEngine): void
  onTask(task: WorkspaceTask): void
}

export function WorkspaceSidebar(props: WorkspaceSidebarProps) {
  return <>
    {props.open && <button className="mobile-sidebar-backdrop" aria-label="Close workspace menu" onClick={props.onClose} />}
    <aside className="sidebar" aria-label="Workspace sidebar" onClick={event => { if (window.innerWidth <= 680 && (event.target as HTMLElement).closest('.nav-button, .sidebar-runtime')) props.onClose() }}>
      <div className="sidebar-header"><div className="sidebar-brand"><span className="brand-mark" aria-hidden="true"><Film size={18} /></span><span className="sidebar-brand-text"><strong>Oyama AI Video Studio</strong><small>Studio spaces</small></span></div><button className="icon-button sidebar-toggle" onClick={props.onToggle} aria-label={props.open ? 'Collapse sidebar' : 'Expand sidebar'}><PanelLeftClose size={17} /></button></div>
      <button className="sidebar-browse" type="button" data-workspace-trigger onClick={props.onBrowse} aria-haspopup="dialog" aria-keyshortcuts="Control+K Meta+K" title="Browse all workspaces (Ctrl+K)"><Search size={15} /><span>Find a tool</span><kbd>Ctrl K</kbd></button>
      <nav className="sidebar-nav" aria-label="Primary navigation"><div className="nav-group"><span className="nav-section-label">Production</span>{workspaceTasks.map(task => {
        const Icon = taskIcons[task.id]
        const active = workspaceTask(props.view)?.id === task.id
        return <button type="button" key={task.id} className={`nav-button ${active ? 'active' : ''}`} title={task.label} aria-current={active ? 'page' : undefined} aria-label={task.label} onClick={() => props.onTask(task.id)}><Icon size={19} /><span>{task.label}</span></button>
      })}</div></nav>
      <div className="sidebar-spacer" />
      <div className="sidebar-status">
        <button type="button" className={`nav-button ${props.view === 'queue' ? 'active' : ''}`} title="Queue" aria-label={`Queue${props.pendingCount ? `, ${props.pendingCount} pending` : ''}`} aria-current={props.view === 'queue' ? 'page' : undefined} onClick={() => props.onNavigate('queue')}><ListVideo size={19} /><span>Queue</span>{props.pendingCount > 0 && <em>{props.pendingCount}</em>}</button>
        <button className={`sidebar-runtime ${props.connected ? 'connected' : 'offline'}`} type="button" onClick={() => props.onNavigate('settings')} title={`${props.workspaceName} · ${props.projectName} · Open engine settings`} aria-label={`Engine ${props.connected ? 'connected' : 'offline'}, models ${props.modelReady ? 'ready' : 'incomplete'}. Open settings`}><span className="sidebar-runtime-indicator" aria-hidden="true"><span className="sidebar-status-dot" /></span><span className="sidebar-runtime-copy" role="status" aria-live="polite"><strong>{props.connected ? 'Engine connected' : 'Offline · Set up'}</strong><small><HardDrive size={12} />{props.modelReady ? 'Models ready' : 'Models incomplete'} · {props.modelCount} files</small></span></button>
        <button type="button" className={`nav-button ${props.view === 'settings' ? 'active' : ''}`} title="Settings" aria-current={props.view === 'settings' ? 'page' : undefined} onClick={() => props.onNavigate('settings')}><Settings size={19} /><span>Settings</span></button>
      </div>
    </aside>
  </>
}
