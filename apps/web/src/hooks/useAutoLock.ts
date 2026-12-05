'use client';

import { useEffect, useRef, useState, useCallback } from 'react';

interface AutoLockOptions {
  timeoutMs?: number;
  warningMs?: number;
  onLock: () => void;
  isSupervisorSession?: boolean;
}

export function useAutoLock({
  timeoutMs = 5 * 60 * 1000,
  warningMs = 30 * 1000,
  onLock,
  isSupervisorSession = false,
}: AutoLockOptions) {
  const effectiveTimeout = isSupervisorSession ? 60 * 1000 : timeoutMs;
  const effectiveWarning = isSupervisorSession ? 10 * 1000 : warningMs;

  const [showWarning, setShowWarning] = useState<boolean>(false);
  const [secondsRemaining, setSecondsRemaining] = useState<number>(effectiveWarning / 1000);

  const lockTimerRef = useRef<any>(null);
  const countdownIntervalRef = useRef<any>(null);

  const executeLock = useCallback(() => {
    if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
    setShowWarning(false);
    onLock();
  }, [onLock]);

  const resetTimer = useCallback(() => {
    if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
    setShowWarning(false);
    setSecondsRemaining(Math.round(effectiveWarning / 1000));

    if (lockTimerRef.current) clearTimeout(lockTimerRef.current);

    const timeUntilWarning = effectiveTimeout - effectiveWarning;

    lockTimerRef.current = setTimeout(() => {
      setShowWarning(true);
      let count = Math.round(effectiveWarning / 1000);

      countdownIntervalRef.current = setInterval(() => {
        count -= 1;
        setSecondsRemaining(count);
        if (count <= 0) {
          executeLock();
        }
      }, 1000);
    }, timeUntilWarning);
  }, [effectiveTimeout, effectiveWarning, executeLock]);

  useEffect(() => {
    const activityEvents = ['touchstart', 'touchend', 'mousedown', 'keydown', 'scroll'];
    const handleUserActivity = () => resetTimer();

    activityEvents.forEach((event) => window.addEventListener(event, handleUserActivity));
    resetTimer();

    return () => {
      activityEvents.forEach((event) => window.removeEventListener(event, handleUserActivity));
      if (lockTimerRef.current) clearTimeout(lockTimerRef.current);
      if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
    };
  }, [resetTimer]);

  return { showWarning, secondsRemaining, resetTimer };
}
