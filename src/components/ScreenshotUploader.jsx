import { useRef, useState, useCallback } from 'react';
import ImagePreview from './ImagePreview';
import { useI18n } from '../i18n/index.jsx';
import { IconImage } from './icons.jsx';
import './ScreenshotUploader.css';

export default function ScreenshotUploader({ screenshots, onScreenshotsChange }) {
  const { t } = useI18n();
  const fileInputRef = useRef(null);
  const [previewSrc, setPreviewSrc] = useState(null);
  const [dragIndex, setDragIndex] = useState(null);
  const [overIndex, setOverIndex] = useState(null);

  const handleFileChange = (e) => {
    const files = Array.from(e.target.files);
    const imageFiles = files.filter((f) => f.type.startsWith('image/'));
    const remaining = 10 - screenshots.length;
    const toAdd = imageFiles.slice(0, remaining);
    if (toAdd.length > 0) {
      onScreenshotsChange([...screenshots, ...toAdd]);
    }
    e.target.value = '';
  };

  const handleRemove = (index) => {
    onScreenshotsChange(screenshots.filter((_, i) => i !== index));
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.currentTarget.classList.remove('drag-over');
    const files = Array.from(e.dataTransfer.files);
    const imageFiles = files.filter((f) => f.type.startsWith('image/'));
    const remaining = 10 - screenshots.length;
    const toAdd = imageFiles.slice(0, remaining);
    if (toAdd.length > 0) {
      onScreenshotsChange([...screenshots, ...toAdd]);
    }
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    e.currentTarget.classList.add('drag-over');
  };

  const handleDragLeave = (e) => {
    e.currentTarget.classList.remove('drag-over');
  };

  const onSortDragStart = useCallback((e, index) => {
    setDragIndex(index);
    e.dataTransfer.effectAllowed = 'move';
  }, []);

  const onSortDragOver = useCallback((e, index) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    setOverIndex(index);
  }, []);

  const onSortDrop = useCallback((e, dropIndex) => {
    e.preventDefault();
    e.stopPropagation();
    if (dragIndex === null || dragIndex === dropIndex) {
      setDragIndex(null);
      setOverIndex(null);
      return;
    }
    const updated = [...screenshots];
    const [moved] = updated.splice(dragIndex, 1);
    updated.splice(dropIndex, 0, moved);
    onScreenshotsChange(updated);
    setDragIndex(null);
    setOverIndex(null);
  }, [dragIndex, screenshots, onScreenshotsChange]);

  const onSortDragEnd = useCallback(() => {
    setDragIndex(null);
    setOverIndex(null);
  }, []);

  return (
    <div className="uploader-section">
      <div className="section-header">
        <h2 className="section-heading-with-icon">
          <IconImage size={18} aria-hidden /> {t('uploader.title')}
        </h2>
        <span className="count-badge">{screenshots.length}/10</span>
      </div>

      {screenshots.length < 10 && (
        <div
          className="drop-zone"
          onClick={() => fileInputRef.current?.click()}
          onDrop={handleDrop}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
        >
          <div className="drop-zone-content">
            <svg className="drop-zone-icon" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
              <circle cx="8.5" cy="8.5" r="1.5" />
              <polyline points="21 15 16 10 5 21" />
            </svg>
            <p>{t('uploader.dropText')}</p>
            <span className="drop-hint">{t('uploader.dropHint')}</span>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            onChange={handleFileChange}
            style={{ display: 'none' }}
          />
        </div>
      )}

      {screenshots.length > 0 && (
        <div className="preview-grid">
          {screenshots.map((file, i) => (
            <div
              key={`${file.name}-${file.size}-${i}`}
              className={`preview-item${dragIndex === i ? ' dragging' : ''}${overIndex === i && dragIndex !== i ? ' drag-over-item' : ''}`}
              draggable
              onDragStart={(e) => onSortDragStart(e, i)}
              onDragOver={(e) => onSortDragOver(e, i)}
              onDrop={(e) => onSortDrop(e, i)}
              onDragEnd={onSortDragEnd}
            >
              <img
                src={URL.createObjectURL(file)}
                alt={`Screenshot ${i + 1}`}
                onClick={() => setPreviewSrc(URL.createObjectURL(file))}
                className="clickable-img"
              />
              <button className="remove-btn" onClick={() => handleRemove(i)}>✕</button>
              <span className="preview-label">{i + 1}</span>
              <span className="drag-handle">⠿</span>
            </div>
          ))}
        </div>
      )}

      <ImagePreview src={previewSrc} alt="Screenshot preview" onClose={() => setPreviewSrc(null)} />
    </div>
  );
}
