import { Icon } from '../../components/Icon'

export const RiskRules = () => {
  const rules = [
    ['Low (0)', '<25', '<0.10', '<0.5'],
    ['Moderate (1)', '25 to <35', '0.10 to <0.25', '0.5 to <1'],
    ['High (2)', '35 to <45', '0.25 to <0.5', '1 to <2'],
    ['Severe (3)', '45 to <55', '0.5 to 1', '2 to 3'],
    ['No Travel (4)', '≥55', '>1', '>3'],
  ]

  return (
    <details className="panel checkpoint-panel risk-rules">
      <summary className="disclosure-summary font-semibold">
        <Icon name="chevron" size={18} />
        How weather risk is calculated
      </summary>
      <p className="mt-3 text-sm text-muted">
        The highest rating across wind, rain, and snow determines checkpoint
        risk. The table shows the base thresholds.
      </p>
      <div className="checkpoint-table">
        <table>
          <thead>
            <tr>
              <th>Rating (score)</th>
              <th>Wind (mph)</th>
              <th>Rain (in/h)</th>
              <th>Snow (in/h)</th>
            </tr>
          </thead>
          <tbody>
            {rules.map(([rating, wind, rain, snow]) => (
              <tr key={rating}>
                <th scope="row">{rating}</th>
                <td>{wind}</td>
                <td>{rain}</td>
                <td>{snow}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="mt-4 list-disc space-y-2 pl-5 text-sm text-muted">
        <li>
          Above 30,000 lb, wind from 45 to under 55 mph becomes No Travel. Above
          40,000 lb, wind from 35 to under 45 mph becomes Severe.
        </li>
        <li>
          Each checkpoint represents the road between the midpoints to its
          neighbors. The route average weights each score by those miles.
        </li>
        <li>
          Incomplete routes and routes with No Travel coverage are excluded from
          recommendation. The remaining routes are ranked by Severe miles,
          High-risk miles, average risk, then travel time.
        </li>
      </ul>
    </details>
  )
}
