import type { TooltipDetails } from '../types/tooltip'

interface TooltipContentProps {
  details: TooltipDetails
}

export const TooltipContent = ({ details }: TooltipContentProps) => {
  return (
    <div className="tooltip-details">
      <div>
        <strong className="tooltip-title">{details.title}</strong>
        {details.subtitle && (
          <p className="tooltip-secondary">{details.subtitle}</p>
        )}
      </div>
      {details.sections?.map((section, index) => (
        <div className="tooltip-section" key={index}>
          {section.title && <strong>{section.title}</strong>}
          {section.time && <p className="tooltip-secondary">{section.time}</p>}
          {section.rows && (
            <dl className="tooltip-values">
              {section.rows.map(({ label, value, status }) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>
                    <strong>{value}</strong>
                    {status && (
                      <span className="tooltip-secondary">{status}</span>
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          )}
          {section.note && <p className="tooltip-note">{section.note}</p>}
        </div>
      ))}
    </div>
  )
}
