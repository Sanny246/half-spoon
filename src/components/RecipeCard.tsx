import {
  ArrowUpRight,
  BookmarkCheck,
  Clock,
  Edit3,
  RefreshCw,
  ShoppingBag,
  Utensils,
} from 'lucide-react';
import { RecipeCandidate } from '../types';

interface RecipeCardProps {
  recipe: RecipeCandidate;
  index: number;
  onOpenEditor: (recipe: RecipeCandidate, focusSection?: 'ingredients' | 'all') => void;
  onSelectForShopping?: (recipe: RecipeCandidate) => void;
  isSelectedForShopping?: boolean;
}

export function RecipeCard({
  recipe,
  index,
  onOpenEditor,
  onSelectForShopping,
  isSelectedForShopping,
}: RecipeCardProps) {
  const metaParts: string[] = [
    `約 ${recipe.totalMinutes} 分鐘（含洗切）`,
    recipe.skillLevelLabel,
    ...recipe.matchedMoods.slice(0, 2),
    ...recipe.matchedRequirements.slice(0, 2),
  ].filter(Boolean);

  return (
    <article className="bg-white rounded-3xl border border-[#181A18]/10 p-5 sm:p-6 space-y-5">
      {/* 1. Dish Title & Clean Unboxed Metadata */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2 text-xs font-medium">
          <span className="text-[#575B56] tabular-nums">
            0{index + 1}. {recipe.isSavedPersonalMenu ? '你存過的拿手菜' : '真實公開食譜推薦'}
          </span>
          {recipe.isSavedPersonalMenu && (
            <span className="inline-flex items-center gap-1 text-[#1B6B4A] font-semibold">
              <BookmarkCheck className="w-4 h-4" />
              <span>我的個人菜單</span>
            </span>
          )}
        </div>

        <h3 className="font-serif text-2xl font-bold text-[#181A18] leading-snug">
          {recipe.displayTitle}
        </h3>

        <p className="text-sm text-[#575B56] leading-relaxed">
          {metaParts.join(' · ')}
        </p>

        {recipe.expiringUsed.length > 0 && (
          <p className="text-sm font-medium text-[#C2591A] flex items-center gap-1.5">
            <Clock className="w-4 h-4 shrink-0" />
            <span>優先消耗快過期食材：{recipe.expiringUsed.join('、')}</span>
          </p>
        )}

        {recipe.noExactMatchNote && (
          <div className="text-sm text-[#575B56] bg-[#F2F1EC] rounded-2xl px-4 py-3 leading-relaxed">
            {recipe.noExactMatchNote}
          </div>
        )}
      </div>

      {/* 2. Verified Real Recipe Source */}
      <div className="pt-4 border-t border-[#181A18]/8 space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[#575B56]">
            公開食譜來源
          </span>
          {recipe.isSavedPersonalMenu && recipe.lastModifiedDate && (
            <span className="text-xs text-[#575B56] tabular-nums">
              上次修改：{recipe.lastModifiedDate}
              {recipe.cookCount ? ` · 煮過 ${recipe.cookCount} 次` : ''}
            </span>
          )}
        </div>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-medium text-[#181A18] leading-snug">
              {recipe.originalRecipe.title}
            </p>
            <p className="text-xs text-[#575B56] mt-0.5">
              {recipe.originalRecipe.sourceSite}
              {recipe.originalRecipe.author ? ` · ${recipe.originalRecipe.author}` : ''}
            </p>
          </div>
          <a
            href={recipe.originalRecipe.url}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#FAF9F6] border border-[#181A18]/12 hover:border-[#1B6B4A] text-xs font-semibold text-[#1B6B4A] inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
          >
            <span>查看原食譜</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>

      {/* 3. Ingredients Comparison */}
      <div className="pt-4 border-t border-[#181A18]/8 space-y-4">
        <div className="space-y-1.5">
          <h4 className="text-sm font-bold text-[#181A18]">家裡已有</h4>
          <p className="text-base text-[#181A18]/90 leading-relaxed">
            {recipe.ingredientsAtHome.length > 0
              ? recipe.ingredientsAtHome
                  .map((i) => (i.amount ? `${i.name} ${i.amount}` : i.name))
                  .join('、')
              : '以冰箱現有食材與常備底味為主'}
          </p>
        </div>

        {recipe.itemsToBuy.length > 0 && (
          <div className="bg-[#FAF9F6] rounded-2xl p-4 space-y-3 border border-[#181A18]/8">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-sm font-bold text-[#181A18] flex items-center gap-1.5">
                <ShoppingBag className="w-4 h-4 text-[#1B6B4A]" />
                <span>順路補買（{recipe.itemsToBuy.length} 樣）</span>
              </h4>
              {onSelectForShopping && (
                <button
                  type="button"
                  onClick={() => onSelectForShopping(recipe)}
                  className={`text-xs font-semibold px-2.5 py-1.5 rounded-lg transition-colors ${
                    isSelectedForShopping
                      ? 'bg-[#1B6B4A] text-white'
                      : 'text-[#1B6B4A] hover:bg-[#1B6B4A]/10'
                  }`}
                >
                  {isSelectedForShopping ? '已帶入順路路線' : '帶入採買路線'}
                </button>
              )}
            </div>
            <ul className="space-y-3">
              {recipe.itemsToBuy.map((buy, bIdx) => (
                <li key={`${buy.name}-${bIdx}`} className="text-sm space-y-0.5">
                  <p className="font-semibold text-[#181A18] text-base">
                    {buy.name} {buy.amount}
                  </p>
                  <p className="text-[#575B56]">
                    缺貨替代：{buy.outOfStockSubstitute}
                  </p>
                  <p className="text-[#575B56]">
                    剩料消耗：{buy.leftoverTip}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* 4. Portion & Staple Reminder */}
      <div className="pt-4 border-t border-[#181A18]/8 flex items-start gap-2.5 text-sm text-[#181A18]/85">
        <Utensils className="w-4 h-4 text-[#575B56] mt-0.5 shrink-0" />
        <p className="leading-relaxed">
          <span className="font-semibold text-[#181A18]">份量與主食提醒：</span>
          {recipe.portionAndStapleNote}
        </p>
      </div>

      {/* 5. Key Steps Summary & Personal Adjustments */}
      <div className="pt-4 border-t border-[#181A18]/8 space-y-3">
        <h4 className="text-sm font-bold text-[#181A18]">重點做法摘要</h4>
        <ol className="space-y-2.5">
          {recipe.steps.map((step, sIdx) => (
            <li
              key={sIdx}
              className="flex items-start gap-3 text-base text-[#181A18]/90 leading-relaxed"
            >
              <span className="w-6 h-6 rounded-full bg-[#F2F1EC] text-[#181A18] text-xs font-bold tabular-nums flex items-center justify-center shrink-0 mt-0.5">
                {sIdx + 1}
              </span>
              <span>{step}</span>
            </li>
          ))}
        </ol>

        {(recipe.personalAdjustments.length > 0 || recipe.customNotes) && (
          <div className="bg-[#C2591A]/7 rounded-2xl p-4 space-y-2 border border-[#C2591A]/18">
            <p className="text-xs font-bold text-[#9C4411]">你的私房調整</p>
            {recipe.personalAdjustments.length > 0 && (
              <ul className="space-y-1 text-sm text-[#181A18] leading-relaxed">
                {recipe.personalAdjustments.map((adj, aIdx) => (
                  <li key={aIdx}>• {adj}</li>
                ))}
              </ul>
            )}
            {recipe.customNotes && (
              <p className="text-sm text-[#181A18] leading-relaxed">
                下次小提醒：{recipe.customNotes}
              </p>
            )}
          </div>
        )}
      </div>

      {/* 6. Bottom Action Row */}
      <div className="pt-4 border-t border-[#181A18]/8 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => onOpenEditor(recipe, 'all')}
          className="min-h-[52px] px-4 rounded-2xl bg-[#1B6B4A] hover:bg-[#145339] active:scale-[0.99] text-white text-base font-semibold flex items-center justify-center gap-2 transition-all"
        >
          <Edit3 className="w-4 h-4 shrink-0" />
          <span>調整並存成我的菜單</span>
        </button>
        <button
          type="button"
          onClick={() => onOpenEditor(recipe, 'ingredients')}
          className="min-h-[52px] px-4 rounded-2xl bg-[#F2F1EC] hover:bg-[#E7E5DC] active:scale-[0.99] text-[#181A18] text-base font-semibold flex items-center justify-center gap-2 transition-all"
        >
          <RefreshCw className="w-4 h-4 shrink-0" />
          <span>換掉不喜歡的食材</span>
        </button>
      </div>
    </article>
  );
}
