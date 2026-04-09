export default function WizardProgressBar({ steps, currentIndex }) {
  const allDone = currentIndex >= steps.length;
  return (
    <div className="wizard-progress" role="list">
      {steps.map((label, i) => {
        const done = allDone || i < currentIndex;
        const active = !allDone && i === currentIndex;
        const pct = done ? 100 : active ? 55 : 0;
        return (
          <div
            key={label}
            className={`wizard-progress-step${active ? ' active' : ''}${done ? ' done' : ''}`}
            role="listitem"
          >
            <div className="wizard-progress-track" aria-hidden>
              <div className="wizard-progress-fill" style={{ width: `${pct}%` }} />
            </div>
            <span className="wizard-progress-label">{label}</span>
          </div>
        );
      })}
    </div>
  );
}
