import { create } from 'zustand'

type Req = { kind: 'prompt' | 'confirm'; title: string; label?: string; defaultValue?: string; danger?: boolean; resolve: (v: string | boolean | null) => void }
export const useDialog = create<{ req: Req | null }>(() => ({ req: null }))

/** In-app replacements for window.prompt / window.confirm. */
export const askText = (title: string, label = '', defaultValue = '') =>
  new Promise<string | null>((resolve) => useDialog.setState({ req: { kind: 'prompt', title, label, defaultValue, resolve: resolve as Req['resolve'] } }))
export const askConfirm = (title: string, danger = true) =>
  new Promise<boolean>((resolve) => useDialog.setState({ req: { kind: 'confirm', title, danger, resolve: ((v: unknown) => resolve(v === true)) as Req['resolve'] } }))
