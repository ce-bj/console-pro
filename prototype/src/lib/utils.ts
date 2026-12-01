import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

// 生成前端临时 ID。crypto.randomUUID 只在安全上下文（HTTPS / localhost）可用，
// 通过局域网 IP 用 http 打开原型时不存在，这里做降级，正式 ID 以后端返回为准。
export function createId(prefix = 'id'): string {
  const c = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined
  if (c && typeof c.randomUUID === 'function') return `${prefix}_${c.randomUUID()}`
  if (c && typeof c.getRandomValues === 'function') {
    const bytes = c.getRandomValues(new Uint8Array(8))
    return `${prefix}_${Date.now().toString(36)}_${Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')}`
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
}
