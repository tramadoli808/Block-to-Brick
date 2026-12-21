import React, { useState } from 'react';
import { Check, Download, Smartphone, WifiOff } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
  showStatusHint?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
  showStatusHint = false,
}) => {
  const { isInstallable, isInstalled, isIOS, isEmbedded, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    if (!showStatusHint) return null;
    return (
      <div className="flex items-center gap-1.5 border border-[#2e8b57]/60 bg-[#111c15] px-2.5 py-1.5 text-[11px] text-[#4fb477]">
        <Check className="h-3.5 w-3.5 shrink-0" />
        <span>Installed as standalone app (offline-ready)</span>
      </div>
    );
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={
          compact
            ? 'flex h-8 items-center gap-1 border border-[#d6a754]/80 bg-[#211a10] px-2 text-[10px] font-semibold text-[#d6a754] hover:border-[#d6a754] hover:bg-[#2a2114]'
            : 'flex h-9 items-center gap-1.5 border border-[#d6a754] bg-[#211a10] px-3 text-[11px] font-semibold text-[#d6a754] hover:bg-[#2c2315]'
        }
        title="Install Block to Brick as an offline standalone app"
      >
        <Download className="h-3.5 w-3.5 shrink-0" />
        <span>{compact ? 'Install' : 'Install App'}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={
            compact
              ? 'flex h-8 items-center gap-1 border border-[#262632] bg-[#0a0a0c] px-2 text-[10px] text-[#d8d4c8] hover:border-[#d6a754]'
              : 'flex h-9 items-center gap-1.5 border border-[#262632] bg-[#0a0a0c] px-3 text-[11px] text-[#d8d4c8] hover:border-[#d6a754]'
          }
        >
          <Smartphone className="h-3.5 w-3.5 shrink-0 text-[#d6a754]" />
          <span>Install on iOS</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
            <div className="w-full max-w-sm border border-[#262632] bg-[#111115] p-5 shadow-2xl">
              <h3 className="text-sm font-semibold text-[#ecebe4]">Install on iPhone / iPad</h3>
              <p className="mt-2 text-xs leading-relaxed text-[#9896a3]">
                1. Tap the <strong className="text-[#ecebe4]">Share</strong> button in the Safari toolbar.
                <br />
                2. Scroll down and tap <strong className="text-[#ecebe4]">Add to Home Screen</strong>.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 h-9 w-full border border-[#262632] bg-[#0a0a0c] text-xs font-medium text-[#ecebe4] hover:border-[#d8d4c8]"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  if (showStatusHint) {
    return (
      <div className="border border-[#262632] bg-[#0a0a0c] px-3 py-2 text-[11px] leading-relaxed text-[#9896a3]">
        {isEmbedded
          ? 'Open this app in its own ChromeOS / Chrome tab (or use the shared URL), then click the Install icon in the Chrome address bar to save it to your Chromebook shelf & play offline.'
          : 'Ready to install: click Chrome’s Install icon in the address bar (or browser menu → Install Block to Brick) to pin it to your ChromeOS launcher / home screen.'}
      </div>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="fixed bottom-3 left-3 z-50 flex items-center gap-2 border border-[#c8963e] bg-[#211a10] px-2.5 py-1.5 text-[11px] font-medium text-[#d6a754] shadow-lg">
      <WifiOff className="h-3.5 w-3.5 shrink-0" />
      <span>Offline Mode — Local saves &amp; uploaded tracks stay active</span>
    </div>
  );
};
