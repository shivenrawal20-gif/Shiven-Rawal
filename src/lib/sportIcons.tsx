import React from 'react';
import {
  Award,
  Bike,
  Circle,
  CircleDot,
  Compass,
  Crosshair,
  Crown,
  Dribbble,
  Dumbbell,
  Feather,
  Flag,
  Gamepad2,
  Gauge,
  Ruler,
  Shield,
  Snowflake,
  Sparkles,
  Swords,
  Target,
  Timer,
  Trophy,
  Users,
  Waves,
  Wind,
} from 'lucide-react';

const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  Award,
  Bike,
  Circle,
  CircleDot,
  Compass,
  Crosshair,
  Crown,
  Dribbble,
  Dumbbell,
  Feather,
  Flag,
  Gamepad2,
  Gauge,
  Ruler,
  Shield,
  Snowflake,
  Sparkles,
  Swords,
  Target,
  Timer,
  Trophy,
  Users,
  Waves,
  Wind,
};

export const AVAILABLE_SPORT_ICONS = Object.keys(ICON_MAP);

export function SportIcon({
  name,
  className = 'w-4 h-4',
}: {
  name?: string | null;
  className?: string;
}) {
  const Component = (name && ICON_MAP[name]) || Trophy;
  return <Component className={className} />;
}
