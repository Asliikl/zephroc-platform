import { useEffect } from 'react';
import './ImagePreview.css';

export default function ImagePreview({ src, alt, onClose }) {
  useEffect(() => {
    const handleKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [onClose]);

  if (!src) return null;

  return (
    <div className="lightbox-overlay" onClick={onClose}>
      <button className="lightbox-close" onClick={onClose}>✕</button>
      <img
        className="lightbox-image"
        src={src}
        alt={alt || 'Preview'}
        onClick={(e) => e.stopPropagation()}
      />
    </div>
  );
}
