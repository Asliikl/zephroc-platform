export function OptionCard({ children, selected, onClick, className = '' }) {
  return (
    <button
      type="button"
      className={`wizard-option-card${selected ? ' selected' : ''}${className ? ` ${className}` : ''}`}
      onClick={onClick}
      aria-pressed={selected}
    >
      {children}
    </button>
  );
}
