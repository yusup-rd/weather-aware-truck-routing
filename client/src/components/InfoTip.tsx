import { useState } from 'react'
import type { ReactNode } from 'react'
import type { TooltipDetails } from '../types/tooltip'
import { TooltipContent } from './TooltipContent'
import {
  autoUpdate,
  arrow,
  flip,
  FloatingArrow,
  FloatingPortal,
  hide,
  offset,
  safePolygon,
  shift,
  useClick,
  useDismiss,
  useFloating,
  useFocus,
  useHover,
  useInteractions,
  useRole,
} from '@floating-ui/react'

interface InfoTipProps {
  children: ReactNode
  className?: string
  details: TooltipDetails
}

export const InfoTip = ({
  children,
  className = '',
  details,
}: InfoTipProps) => {
  const [open, setOpen] = useState(false)
  const [arrowElement, setArrowElement] = useState<SVGSVGElement | null>(null)
  const { refs, floatingStyles, context, isPositioned, middlewareData } =
    useFloating({
      open,
      onOpenChange: setOpen,
      placement: 'top',
      strategy: 'fixed',
      middleware: [
        offset(9),
        flip({ padding: 12 }),
        shift({ padding: 12 }),
        arrow({ element: arrowElement }),
        hide(),
      ],
      whileElementsMounted: autoUpdate,
    })
  const hover = useHover(context, {
    mouseOnly: true,
    move: false,
    handleClose: safePolygon(),
  })
  const focus = useFocus(context)
  const click = useClick(context)
  const dismiss = useDismiss(context)
  const role = useRole(context, { role: 'tooltip' })
  const { getReferenceProps, getFloatingProps } = useInteractions([
    hover,
    focus,
    click,
    dismiss,
    role,
  ])

  return (
    <>
      <button
        ref={refs.setReference}
        type="button"
        className={`info-trigger ${className}`}
        {...getReferenceProps()}
      >
        {children}
      </button>
      {open && (
        <FloatingPortal>
          <div
            ref={refs.setFloating}
            className="info-tooltip"
            style={{
              ...floatingStyles,
              visibility:
                isPositioned && !middlewareData.hide?.referenceHidden
                  ? 'visible'
                  : 'hidden',
            }}
            {...getFloatingProps()}
          >
            <FloatingArrow
              ref={setArrowElement}
              context={context}
              className="info-tooltip-arrow"
            />
            <div className="info-tooltip-content">
              <TooltipContent details={details} />
            </div>
          </div>
        </FloatingPortal>
      )}
    </>
  )
}
