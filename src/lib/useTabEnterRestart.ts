import { useEffect, useRef, useState } from 'react';

/**
 * Monkeytype-style Tab + Enter instant restart hook.
 * Pressing Tab arms the restart shortcut for 1.6s (preventing focus jump);
 * pressing Enter immediately triggers `onRestart`. Any other key cancels.
 */
export function useTabEnterRestart(onRestart: () => void, enabled = true) {
  const [tabArmed, setTabArmed] = useState(false);
  const tabArmedRef = useRef(false);
  const onRestartRef = useRef(onRestart);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    onRestartRef.current = onRestart;
  }, [onRestart]);

  useEffect(() => {
    if (!enabled) {
      tabArmedRef.current = false;
      setTabArmed(false);
      if (timerRef.current) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      return;
    }

    const disarm = () => {
      tabArmedRef.current = false;
      setTabArmed(false);
      if (timerRef.current) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.key === 'Tab') {
        e.preventDefault();
        tabArmedRef.current = true;
        setTabArmed(true);
        if (timerRef.current) window.clearTimeout(timerRef.current);
        timerRef.current = window.setTimeout(disarm, 1600);
        return;
      }

      if (e.key === 'Enter' && tabArmedRef.current) {
        e.preventDefault();
        disarm();
        onRestartRef.current();
        return;
      }

      if (tabArmedRef.current && e.key !== 'Shift') {
        disarm();
      }
    };

    window.addEventListener('keydown', handleKeyDown, { capture: true });
    return () => {
      window.removeEventListener('keydown', handleKeyDown, { capture: true });
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, [enabled]);

  return { tabArmed };
}
