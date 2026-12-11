export type WindowSnap = 'left-half' | 'right-half' | 'center' | 'maximize' | 'other-screen';

export interface ScreenBounds {
  availLeft: number;
  availTop: number;
  availWidth: number;
  availHeight: number;
  label?: string;
}

export interface WindowRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface ScreenDetailsLike {
  screens: readonly ScreenBounds[];
  currentScreen: ScreenBounds;
}

type WindowWithScreens = Window & {
  getScreenDetails?: () => Promise<ScreenDetailsLike>;
};

export function readScreenBounds(win: Window): ScreenBounds {
  const screen = win.screen as Screen & { availLeft?: number; availTop?: number };
  return {
    availLeft: screen.availLeft ?? 0,
    availTop: screen.availTop ?? 0,
    availWidth: Math.max(320, screen.availWidth || win.innerWidth || 1280),
    availHeight: Math.max(240, screen.availHeight || win.innerHeight || 800),
  };
}

/**
 * Compute target window coordinates inside a screen's available work area.
 */
export function computeSnapRect(screen: ScreenBounds, snap: Exclude<WindowSnap, 'other-screen'>): WindowRect {
  const { availLeft, availTop, availWidth, availHeight } = screen;
  if (snap === 'left-half') {
    return { left: Math.round(availLeft), top: Math.round(availTop), width: Math.floor(availWidth / 2), height: Math.round(availHeight) };
  }
  if (snap === 'right-half') {
    const leftWidth = Math.floor(availWidth / 2);
    return {
      left: Math.round(availLeft + leftWidth),
      top: Math.round(availTop),
      width: Math.ceil(availWidth - leftWidth),
      height: Math.round(availHeight),
    };
  }
  if (snap === 'center') {
    const width = Math.max(480, Math.min(Math.round(availWidth * 0.8), availWidth));
    const height = Math.max(420, Math.min(Math.round(availHeight * 0.86), availHeight));
    return {
      left: Math.round(availLeft + (availWidth - width) / 2),
      top: Math.round(availTop + (availHeight - height) / 2),
      width,
      height,
    };
  }
  return { left: Math.round(availLeft), top: Math.round(availTop), width: Math.round(availWidth), height: Math.round(availHeight) };
}

/**
 * Pick the next screen in a multi-display setup that differs from currentScreen.
 */
export function pickOtherScreen<T extends ScreenBounds>(screens: readonly T[], currentScreen?: T): T | undefined {
  if (screens.length < 2) return undefined;
  const currentIndex = currentScreen ? screens.indexOf(currentScreen) : -1;
  if (currentIndex >= 0) return screens[(currentIndex + 1) % screens.length];
  if (currentScreen) {
    const other = screens.find((item) => item.availLeft !== currentScreen.availLeft || item.availTop !== currentScreen.availTop);
    if (other) return other;
  }
  return screens[1];
}

export function buildDetachedWindowFeatures(win: Window): string {
  const screen = readScreenBounds(win);
  const width = Math.min(980, Math.max(480, Math.round(screen.availWidth * 0.48)));
  const height = Math.min(920, Math.max(540, Math.round(screen.availHeight * 0.88)));
  const left = Math.round(screen.availLeft + screen.availWidth - width);
  const top = Math.round(screen.availTop + (screen.availHeight - height) / 2);
  return `popup=yes,width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=yes`;
}

export function findScreenForWindow<T extends ScreenBounds>(screens: readonly T[], targetWin: Window): T | undefined {
  if (!screens.length) return undefined;
  const cx = (targetWin.screenX ?? 0) + (targetWin.outerWidth || targetWin.innerWidth || 0) / 2;
  const cy = (targetWin.screenY ?? 0) + (targetWin.outerHeight || targetWin.innerHeight || 0) / 2;
  return screens.find((s) =>
    cx >= s.availLeft && cx <= s.availLeft + s.availWidth &&
    cy >= s.availTop && cy <= s.availTop + s.availHeight,
  );
}

export async function snapDetachedWindow(
  hostWin: Window,
  snap: WindowSnap,
  targetWin: Window = hostWin,
): Promise<{ ok: boolean; message: string }> {
  const host = hostWin as WindowWithScreens;
  if (snap === 'other-screen') {
    if (!host.getScreenDetails) {
      return { ok: false, message: '当前浏览器不支持跨屏定位 API，请将独立窗口拖至另一块屏幕后再贴靠' };
    }
    try {
      const details = await host.getScreenDetails();
      const current = findScreenForWindow(details.screens, targetWin) ?? details.currentScreen;
      const target = pickOtherScreen(details.screens, current);
      if (!target) {
        return { ok: false, message: '未检测到第二块可用屏幕，请确认已连接扩展显示器' };
      }
      const rect = computeSnapRect(target, 'maximize');
      targetWin.moveTo(rect.left, rect.top);
      targetWin.resizeTo(rect.width, rect.height);
      targetWin.focus();
      return { ok: true, message: target.label ? `已移至屏幕「${target.label}」` : '已移至另一块屏幕' };
    } catch {
      return { ok: false, message: '未获得跨屏管理权限，请直接将独立窗口拖至另一块屏幕' };
    }
  }

  let bounds = readScreenBounds(targetWin);
  if (host.getScreenDetails) {
    try {
      const details = await host.getScreenDetails();
      bounds = findScreenForWindow(details.screens, targetWin) ?? details.currentScreen ?? bounds;
    } catch {
      // Fallback cleanly to window.screen when multi-screen permission is absent.
    }
  }
  const rect = computeSnapRect(bounds, snap);
  try {
    targetWin.moveTo(rect.left, rect.top);
    targetWin.resizeTo(rect.width, rect.height);
    targetWin.focus();
    const labels: Record<Exclude<WindowSnap, 'other-screen'>, string> = {
      'left-half': '已贴靠左半屏',
      'right-half': '已贴靠右半屏',
      center: '已居中窗口',
      maximize: '已铺满当前屏幕',
    };
    return { ok: true, message: labels[snap] };
  } catch {
    return { ok: false, message: '浏览器限制了此窗口的位置调整' };
  }
}
