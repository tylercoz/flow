import { useState } from 'react'
import type { TransformPlan } from '../domain/ResourceTransformer'
import { useApp } from './AppProvider'
import { useEscapeKey } from './useEscapeKey'
import { modalRef } from './modalFocus'
interface TransformConfirmProps {
  kindLabel: string
  plan: TransformPlan
  /** True when the new kind is typed and the Resource has no Data Type yet. */
  needsType: boolean
  onConfirm: (typeId?: string) => void
  onCancel: () => void
}
const plural = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`
export function TransformConfirm({ kindLabel, plan, needsType, onConfirm, onCancel }: TransformConfirmProps) {
  const { workspace } = useApp()
  const [typeId, setTypeId] = useState(workspace.types[0]?.id ?? '')
  useEscapeKey(onCancel)
  return (
    <div className="dialog-backdrop">
      <div className="dialog" ref={modalRef} role="alertdialog" aria-modal="true" aria-labelledby="transform-title">
        <p id="transform-title">
          Transform to {kindLabel}?
          {plan.droppedFields.length > 0 && ` These fields are dropped: ${plan.droppedFields.join(', ')}.`}
          {plan.droppedLinks > 0 && ` ${plural(plan.droppedLinks, 'link')} no longer fit and will be removed.`}
        </p>
        {needsType && (
          <label>
            Data type{' '}
            <select aria-label="Data type" value={typeId} onChange={(e) => setTypeId(e.target.value)}>
              {workspace.types.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name || 'Unnamed type'}
                </option>
              ))}
            </select>
          </label>
        )}
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="btn-danger" onClick={() => onConfirm(needsType ? typeId : undefined)}>
          Transform
        </button>
      </div>
    </div>
  )
}
