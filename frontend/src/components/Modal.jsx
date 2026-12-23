import React, { useEffect, useId, useRef } from 'react';

export default function Modal({ title, onClose, wide = false, children }) {
  const ref = useRef(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={ref}
      className={`modal-card${wide ? ' modal-wide' : ''}`}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        if (event.clientX < bounds.left || event.clientX > bounds.right ||
            event.clientY < bounds.top || event.clientY > bounds.bottom) onClose();
      }}
    >
      <div className="modal-header">
        <h2 className="card-title" id={titleId}>{title}</h2>
        <button type="button" className="btn btn-sm btn-secondary" onClick={onClose}>Close</button>
      </div>
      {children}
    </dialog>
  );
}
