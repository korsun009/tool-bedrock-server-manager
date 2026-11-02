import type { LucideIcon } from 'lucide-react'

export function IconTile({ icon: Icon, size = 20, className = '' }: { icon: LucideIcon; size?: number; className?: string }): React.JSX.Element {
  return <span className={`icon-tile ${className}`.trim()} aria-hidden="true"><Icon size={size} aria-hidden="true"/></span>
}
