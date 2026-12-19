import React, { useEffect, useState } from 'react';
import type { GameSettings } from '../game/types';

interface TypewriterTextProps {
  text: string;
  speed: GameSettings['textSpeed'];
  className?: string;
}

export const TypewriterText: React.FC<TypewriterTextProps> = ({ text, speed, className = '' }) => {
  const [shown, setShown] = useState(speed === 'instant' ? text : '');

  useEffect(() => {
    if (speed === 'instant') {
      setShown(text);
      return;
    }
    const stepMs = speed === 'snappy' ? 9 : 22;
    const chunk = speed === 'snappy' ? 3 : 1;
    let idx = 0;
    setShown('');
    const timer = window.setInterval(() => {
      idx += chunk;
      if (idx >= text.length) {
        setShown(text);
        window.clearInterval(timer);
      } else {
        setShown(text.slice(0, idx));
      }
    }, stepMs);
    return () => window.clearInterval(timer);
  }, [text, speed]);

  return <span className={className}>{shown}</span>;
};
