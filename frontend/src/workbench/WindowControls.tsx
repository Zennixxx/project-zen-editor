import { Minus, Square, X } from 'lucide-react';
import { closeWindow, minimiseWindow, toggleMaximiseWindow } from '../services/window';

export function WindowControls() {
  return (
    <div className="flex h-full">
      <button type="button" title="Minimize" className="wb-winctl" onClick={minimiseWindow}>
        <Minus size={14} />
      </button>
      <button type="button" title="Maximize" className="wb-winctl" onClick={toggleMaximiseWindow}>
        <Square size={11} />
      </button>
      <button type="button" title="Close" className="wb-winctl wb-winctl-close" onClick={closeWindow}>
        <X size={15} />
      </button>
    </div>
  );
}
