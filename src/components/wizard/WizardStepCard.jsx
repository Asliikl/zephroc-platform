export default function WizardStepCard({ title, description, children, flush, headerEnd }) {
  return (
    <div className="wizard-step-card wizard-step-card--active">
      <div className={`wizard-step-card-head${headerEnd ? ' wizard-step-card-head--with-action' : ''}`}>
        <div className="wizard-step-card-head-main">
          <h2 className="wizard-step-card-title">{title}</h2>
          {description ? <p className="wizard-step-card-desc">{description}</p> : null}
        </div>
        {headerEnd ? <div className="wizard-step-card-head-action">{headerEnd}</div> : null}
      </div>
      <div className={flush ? 'wizard-step-card-body wizard-step-card-body--flush' : 'wizard-step-card-body'}>{children}</div>
    </div>
  );
}
