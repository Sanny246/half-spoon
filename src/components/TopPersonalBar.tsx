import { BookMarked, ChefHat, SlidersHorizontal } from 'lucide-react';
import { SKILL_META, UserProfile } from '../types';
import { getDisplayName } from '../lib/storage';

interface TopPersonalBarProps {
  profile: UserProfile;
  savedCount: number;
  activeView: 'planner' | 'my_menus';
  onToggleView: (view: 'planner' | 'my_menus') => void;
  onOpenProfileModal: () => void;
}

export function TopPersonalBar({
  profile,
  savedCount,
  activeView,
  onToggleView,
  onOpenProfileModal,
}: TopPersonalBarProps) {
  const displayName = getDisplayName(profile);
  const skillLabel = SKILL_META[profile.skillLevel].label;

  return (
    <header className="sticky top-0 z-30 h-14 bg-[#FAF9F6]/92 backdrop-blur-md border-b border-[#181A18]/8">
      <div className="max-w-6xl mx-auto h-full px-4 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => onToggleView('planner')}
          className="font-serif text-lg font-bold tracking-tight text-[#181A18] whitespace-nowrap shrink-0 flex items-center gap-1.5 min-h-[44px]"
        >
          <span>半勺人間</span>
        </button>

        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onOpenProfileModal}
            aria-label="修改個人稱呼與廚藝等級"
            className="min-h-[44px] px-3 py-1.5 rounded-full bg-[#F2F1EC] hover:bg-[#E7E5DC] text-[#181A18] text-sm font-medium flex items-center gap-1.5 transition-colors max-w-[170px] sm:max-w-none"
          >
            <ChefHat className="w-4 h-4 text-[#1B6B4A] shrink-0" />
            <span className="truncate">
              {displayName}｜{skillLabel}
            </span>
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#575B56] shrink-0" />
          </button>

          <button
            type="button"
            onClick={() =>
              onToggleView(activeView === 'my_menus' ? 'planner' : 'my_menus')
            }
            className={`min-h-[44px] px-3.5 py-1.5 rounded-full text-sm font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
              activeView === 'my_menus'
                ? 'bg-[#1B6B4A] text-white'
                : 'bg-white border border-[#181A18]/12 text-[#181A18] hover:border-[#1B6B4A]'
            }`}
          >
            <BookMarked className="w-4 h-4 shrink-0" />
            <span>我的菜單</span>
            <span className="tabular-nums opacity-85">({savedCount})</span>
          </button>
        </div>
      </div>
    </header>
  );
}
