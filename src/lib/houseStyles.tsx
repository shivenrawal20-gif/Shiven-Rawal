import React from 'react';

export const OFFICIAL_HOUSE_COLORS: Record<string, string> = {
  unity: '#2563EB',
  freedom: '#DC2626',
  equality: '#16A34A',
  peace: '#FFFFFF',
};

type HouseLike =
  | {
      name?: string;
      slug?: string;
      colorHex?: string;
      logoUrl?: string | null;
    }
  | null
  | undefined;

export function getCanonicalHouseColor(house?: { slug?: string; colorHex?: string } | null): string {
  if (!house) return '#64748B';
  const slug = (house.slug || '').toLowerCase();
  if (slug && OFFICIAL_HOUSE_COLORS[slug]) {
    return OFFICIAL_HOUSE_COLORS[slug];
  }
  return house.colorHex || '#64748B';
}

export function isPeaceHouse(house?: { slug?: string; colorHex?: string; name?: string } | null): boolean {
  if (!house) return false;
  const slug = (house.slug || '').toLowerCase();
  if (slug === 'peace') return true;
  const hex = (house.colorHex || '').trim().toUpperCase();
  return hex === '#FFFFFF' || hex === '#FFF' || hex === '#F8FAFC';
}

export function getHouseTheme(house?: HouseLike) {
  const hex = getCanonicalHouseColor(house);
  const peace = isPeaceHouse(house);
  return {
    hex,
    isPeaceWhite: peace,
    label: house?.name || 'House',
    chartFill: peace ? '#F1F5F9' : hex,
    chartStroke: peace ? '#475569' : hex,
    emblemStyle: {
      backgroundColor: hex,
      color: peace ? '#0F172A' : '#FFFFFF',
      borderColor: peace ? '#94A3B8' : hex,
    } as React.CSSProperties,
    badgeStyle: {
      backgroundColor: peace ? '#FFFFFF' : `${hex}14`,
      color: peace ? '#0F172A' : hex,
      borderColor: peace ? '#CBD5E1' : `${hex}55`,
    } as React.CSSProperties,
    topBarStyle: {
      backgroundColor: peace ? '#E2E8F0' : hex,
    } as React.CSSProperties,
    accentBorderStyle: {
      borderLeftColor: peace ? '#64748B' : hex,
    } as React.CSSProperties,
  };
}

export function HouseEmblem({
  house,
  size = 'md',
}: {
  house?: HouseLike;
  size?: 'xs' | 'sm' | 'md' | 'lg';
}) {
  const theme = getHouseTheme(house);
  const dims =
    size === 'xs'
      ? 'w-6 h-6 text-[11px] rounded-md'
      : size === 'sm'
        ? 'w-8 h-8 text-xs rounded-lg'
        : size === 'lg'
          ? 'w-16 h-16 text-2xl rounded-xl'
          : 'w-11 h-11 text-base rounded-lg';

  if (house?.logoUrl) {
    return (
      <img
        src={house.logoUrl}
        alt={`${house.name} Official Logo`}
        className={`${dims} object-cover bg-white shrink-0 border-2`}
        style={{ borderColor: theme.isPeaceWhite ? '#94A3B8' : theme.hex }}
      />
    );
  }

  return (
    <div
      className={`${dims} flex items-center justify-center font-extrabold shrink-0 border shadow-xs select-none`}
      style={theme.emblemStyle}
      aria-label={`${house?.name || 'House'} emblem`}
    >
      {house?.name ? house.name[0].toUpperCase() : 'H'}
    </div>
  );
}

export function HouseColorDot({ house }: { house?: HouseLike }) {
  const theme = getHouseTheme(house);
  return (
    <span
      className={`inline-block w-3 h-3 rounded-full shrink-0 ${
        theme.isPeaceWhite ? 'border-2 border-slate-500' : 'border border-black/15'
      }`}
      style={{ backgroundColor: theme.hex }}
      title={`${house?.name || 'House'} (${theme.hex})`}
    />
  );
}
