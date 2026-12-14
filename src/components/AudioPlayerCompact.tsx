import React, { useState, useEffect } from 'react';
import { audioEngine, type InputMode } from '../dsp/AudioEngine';
import { Play, Square } from 'lucide-react';
import { ThemeMode } from '../types/config';
import { Key, Segmented } from './ui';

interface AudioPlayerCompactProps {
  theme?: ThemeMode;
  className?: string;
}

export const AudioPlayerCompact: React.FC<AudioPlayerCompactProps> = ({ className = '' }) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const [inputMode, setInputMode] = useState<InputMode>(() => audioEngine.getInputMode());

  // Sync state if audio stopped or input mode changed externally
  useEffect(() => {
    const interval = setInterval(() => {
      const running = audioEngine.getIsRunning();
      if (running !== isPlaying) {
        setIsPlaying(running);
      }
      const currentMode = audioEngine.getInputMode();
      if (currentMode !== inputMode) {
        setInputMode(currentMode);
      }
    }, 200);
    return () => clearInterval(interval);
  }, [isPlaying, inputMode]);

  const togglePlayback = () => {
    const running = audioEngine.togglePlay();
    setIsPlaying(running);
    setInputMode(audioEngine.getInputMode());
  };

  const handleSelectMode = async (mode: InputMode) => {
    setInputMode(mode);
    await audioEngine.setInputMode(mode);
    setInputMode(audioEngine.getInputMode());
    setIsPlaying(audioEngine.getIsRunning());
  };

  return (
    <div
      className={`w-[275px] relative -left-[3px] -top-[3px] z-10 flex flex-col items-end gap-[24px] pr-[24px] select-none ${className}`}
    >
      {/* Floating PROJECT / SYSTEM style joined 3D switch */}
      <Segmented
        label="Audition input source"
        size="mic"
        value={inputMode}
        onChange={handleSelectMode}
        options={[
          { id: 'sample', label: 'SAMPLE', title: 'Use built-in vocal speech loop' },
          { id: 'mic', label: 'MIC', title: 'Use live microphone input' }
        ]}
        itemClassName="w-[53px]"
      />

      {/* Floating separate EP Sample Tool 3D PLAY button */}
      <Key
        onClick={togglePlayback}
        title={
          isPlaying
            ? 'Stop audition playback'
            : inputMode === 'mic'
            ? 'Audition preset with live microphone input'
            : 'Audition preset with speech sample'
        }
        variant={isPlaying ? 'accent' : 'dark'}
        pressed={isPlaying}
        className="h-[26px] w-[76px]"
      >
        {isPlaying ? (
          <>
            <Square className="w-2.5 h-2.5 fill-current text-white" />
            <span>STOP</span>
          </>
        ) : (
          <>
            <Play className="w-2.5 h-2.5 fill-current text-white" />
            <span>PLAY</span>
          </>
        )}
      </Key>
    </div>
  );
};

