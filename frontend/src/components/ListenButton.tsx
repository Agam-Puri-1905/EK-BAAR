import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { synthesizeSpeech } from '../api';

interface ListenButtonProps {
  text: string;
}

export default function ListenButton({ text }: ListenButtonProps) {
  const { t, i18n } = useTranslation();
  const [status, setStatus] = useState<'idle' | 'loading' | 'playing'>('idle');
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const stopPlayback = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setStatus('idle');
  };

  const handlePlay = async () => {
    if (status !== 'idle') {
      stopPlayback();
      return;
    }

    const lang: 'en' | 'hi' = i18n.language?.startsWith('hi') ? 'hi' : 'en';
    setStatus('loading');

    try {
      const { audioUrl } = await synthesizeSpeech(text, lang);
      const audio = new Audio(audioUrl);
      audioRef.current = audio;
      audio.onended = () => setStatus('idle');
      audio.onerror = () => setStatus('idle');
      setStatus('playing');
      await audio.play();
    } catch {
      // Fallback to browser SpeechSynthesis if /speech endpoint is not yet active
      if ('speechSynthesis' in window) {
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = lang === 'hi' ? 'hi-IN' : 'en-IN';
        utterance.onend = () => setStatus('idle');
        utterance.onerror = () => setStatus('idle');
        setStatus('playing');
        window.speechSynthesis.speak(utterance);
      } else {
        setStatus('idle');
      }
    }
  };

  const label =
    status === 'loading'
      ? t('common.listenPreparing')
      : status === 'playing'
        ? t('common.listening')
        : t('common.listen');

  return (
    <button
      type="button"
      onClick={() => void handlePlay()}
      className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-border bg-card-bg px-4 py-2 text-sm font-medium text-primary shadow-sm transition-transform duration-100 hover:border-primary/40 active:scale-[0.97]"
    >
      <svg
        aria-hidden="true"
        className="h-4 w-4 shrink-0"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
        <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
        <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
      </svg>
      <span>{label}</span>
    </button>
  );
}
