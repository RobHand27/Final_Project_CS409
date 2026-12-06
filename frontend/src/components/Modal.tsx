import { useAppState } from '../context/AppStateContext';

export function Modal() {
  const { modal, closeModal } = useAppState();

  return (
    <div
      className={`overlay${modal ? ' open' : ''}`}
      id="overlay"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          closeModal();
        }
      }}
    >
      <div className="modal" id="modal">
        {modal ? (
          <>
            <h3>{modal.title}</h3>
            <p>{modal.text}</p>
            <div className={`modal-actions${modal.confirmText ? ' has-confirm' : ''}`}>
              <button className="secondary" id="closeModal" onClick={closeModal}>
                {modal.confirmText ? 'Cancel' : 'Close'}
              </button>
              {modal.confirmText ? (
                <button
                  className="primary"
                  id="confirmModal"
                  onClick={() => {
                    const confirmAction = modal.onConfirm;
                    closeModal();
                    confirmAction?.();
                  }}
                >
                  {modal.confirmText}
                </button>
              ) : null}
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
