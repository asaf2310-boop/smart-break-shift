import { useEffect, useState } from "react";
import { Download, Share, SquarePlus, X } from "lucide-react";
import { isNativeApp } from "@/lib/nativePlatform";
import {
  canPromptInstall,
  isIos,
  isStandaloneDisplay,
  promptInstall,
  subscribeInstallPrompt,
} from "@/lib/pwa";

const DISMISS_KEY = "pwa_install_banner_dismissed_at";
const DISMISS_DAYS = 14;

function recentlyDismissed() {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY) || 0);
    return at > 0 && Date.now() - at < DISMISS_DAYS * 24 * 60 * 60 * 1000;
  } catch {
    return false;
  }
}

/**
 * "Add to home screen" helper.
 * Android/Chrome: one-tap install button (beforeinstallprompt).
 * iPhone/iPad: Safari has no install API, so show the Share → Add to Home Screen steps.
 */
export default function InstallAppBanner() {
  const [canInstall, setCanInstall] = useState(canPromptInstall());
  const [hidden, setHidden] = useState(
    () => isNativeApp || isStandaloneDisplay() || recentlyDismissed()
  );
  const ios = isIos();

  useEffect(() => subscribeInstallPrompt(() => setCanInstall(canPromptInstall())), []);

  if (hidden || (!canInstall && !ios)) return null;

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      /* private mode */
    }
    setHidden(true);
  };

  const install = async () => {
    const outcome = await promptInstall();
    if (outcome === "accepted") setHidden(true);
  };

  return (
    <div
      role="region"
      aria-label="התקנת האפליקציה במסך הבית"
      dir="rtl"
      className="fixed inset-x-3 z-[60] mx-auto max-w-md rounded-2xl border border-slate-200 bg-white/95 p-4 shadow-xl backdrop-blur"
      style={{ bottom: "calc(env(safe-area-inset-bottom, 0px) + 12px)" }}
    >
      <div className="flex items-start gap-3">
        <img
          src="/pwa/icon-192.png"
          alt=""
          width={44}
          height={44}
          className="h-11 w-11 shrink-0 rounded-xl border border-slate-100"
        />
        <div className="min-w-0 flex-1 text-sm text-slate-700">
          <p className="font-semibold text-slate-900">הוספה למסך הבית</p>
          {canInstall ? (
            <p className="mt-0.5">התקינו את המערכת כאפליקציה — פתיחה מהירה במסך מלא.</p>
          ) : (
            <ol className="mt-1 space-y-1 leading-6">
              <li>
                1. הקישו על{" "}
                <Share className="inline h-4 w-4 align-[-3px] text-blue-600" aria-label="שיתוף" />{" "}
                שיתוף
              </li>
              <li>
                2. בחרו{" "}
                <SquarePlus className="inline h-4 w-4 align-[-3px] text-slate-700" aria-hidden="true" />{" "}
                „הוספה למסך הבית"
              </li>
            </ol>
          )}
          {canInstall && (
            <button
              type="button"
              onClick={install}
              className="mt-3 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              התקנה
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label="סגירה"
          className="-m-1 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
