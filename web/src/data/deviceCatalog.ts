import type { DeviceCategory, OsPlatform } from '../types/inspection';

export interface Level1Meta {
  id: DeviceCategory;
  allowedOs: OsPlatform[];
  defaultOs: OsPlatform;
}

export interface Level2Meta {
  id: OsPlatform;
  mvpReady: boolean;
  quickCommand: string;
}

export const LEVEL1_OPTIONS: Level1Meta[] = [
  {
    id: 'desktop',
    allowedOs: ['mac', 'win', 'unix'],
    defaultOs: 'mac',
  },
  {
    id: 'laptop',
    allowedOs: ['mac', 'win', 'unix'],
    defaultOs: 'mac',
  },
  {
    id: 'phone',
    allowedOs: ['ios', 'android'],
    defaultOs: 'ios',
  },
];

export const LEVEL2_OPTIONS: Level2Meta[] = [
  {
    id: 'mac',
    mvpReady: true,
    quickCommand: 'zsh ~/Downloads/2nd-checker-macos.sh',
  },
  {
    id: 'win',
    mvpReady: false,
    quickCommand:
      'powershell -ExecutionPolicy Bypass -File "$HOME\\Downloads\\2nd-checker-windows.ps1"',
  },
  {
    id: 'unix',
    mvpReady: false,
    quickCommand: 'bash ~/Downloads/2nd-checker-linux.sh',
  },
  {
    id: 'ios',
    mvpReady: false,
    quickCommand: 'bash ~/Downloads/2nd-checker-ios.sh',
  },
  {
    id: 'android',
    mvpReady: false,
    quickCommand: 'bash ~/Downloads/2nd-checker-android.sh',
  },
];

export function getLevel1(id: DeviceCategory): Level1Meta {
  return LEVEL1_OPTIONS.find((item) => item.id === id) ?? LEVEL1_OPTIONS[1];
}

export function getLevel2(id: OsPlatform): Level2Meta {
  return LEVEL2_OPTIONS.find((item) => item.id === id) ?? LEVEL2_OPTIONS[0];
}

export function getQuickCommand(category: DeviceCategory, platform: OsPlatform): string {
  if (platform === 'unix') {
    if (category === 'desktop') {
      return 'cat /sys/class/dmi/id/board_vendor /sys/class/dmi/id/board_name 2>/dev/null; lscpu | grep -m1 "Model name"; free -h | awk \'/Mem:/ {print "RAM:", $2}\'';
    }
    return 'bash ~/Downloads/2nd-checker-linux.sh';
  }
  if (platform === 'win') {
    if (category === 'desktop') {
      return 'powershell -Command "Get-CimInstance Win32_BaseBoard | Select Manufacturer,Product; Get-CimInstance Win32_ComputerSystemProduct | Select Name,IdentifyingNumber"';
    }
    return 'powershell -ExecutionPolicy Bypass -File "$HOME\\Downloads\\2nd-checker-windows.ps1"';
  }
  return getLevel2(platform).quickCommand;
}
