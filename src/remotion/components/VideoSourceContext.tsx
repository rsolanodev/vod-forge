import React, { createContext, useContext, useMemo } from 'react';
import { staticFile } from 'remotion';
import {
  createVideoSourceAdapter,
  type MediaSource,
  type VideoSourceAdapter,
} from '../../shared/index.js';

interface VideoSourceContextValue {
  adapter: VideoSourceAdapter;
  resolveSrc: (publicRelativeOrUrl: string) => string;
}

const VideoSourceContext = createContext<VideoSourceContextValue | null>(null);

export function resolveMediaSrc(publicRelativeOrUrl: string): string {
  if (/^https?:\/\//i.test(publicRelativeOrUrl) || publicRelativeOrUrl.startsWith('data:')) {
    return publicRelativeOrUrl;
  }
  const normalized = publicRelativeOrUrl.replace(/^\/+/, '');
  return staticFile(normalized);
}

export const VideoSourceProvider: React.FC<{
  source: MediaSource;
  children: React.ReactNode;
}> = ({ source, children }) => {
  const value = useMemo<VideoSourceContextValue>(() => {
    return {
      adapter: createVideoSourceAdapter(source),
      resolveSrc: resolveMediaSrc,
    };
  }, [source]);

  return (
    <VideoSourceContext.Provider value={value}>
      {children}
    </VideoSourceContext.Provider>
  );
};

export function useVideoSource(): VideoSourceContextValue {
  const ctx = useContext(VideoSourceContext);
  if (!ctx) {
    throw new Error('useVideoSource must be used inside <VideoSourceProvider>.');
  }
  return ctx;
}
