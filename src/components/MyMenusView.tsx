import { useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  CopyPlus,
  Download,
  Edit3,
  Flame,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  FLAVOR_TAG_OPTIONS,
  RecipeCandidate,
  SavedPersonalMenu,
  UserProfile,
} from '../types';
import { exportBackupJson, parseBackupJson } from '../lib/storage';

interface MyMenusViewProps {
  profile: UserProfile;
  nickname: string;
  savedMenus: SavedPersonalMenu[];
  onBackToPlanner: () => void;
  onEditSavedMenu: (candidate: RecipeCandidate) => void;
  onDuplicateMenu: (menu: SavedPersonalMenu) => void;
  onIncrementCookCount: (id: string) => void;
  onDeleteMenu: (id: string) => void;
  onImportBackup: (
    menus: SavedPersonalMenu[],
    importedProfile?: Partial<UserProfile>
  ) => void;
}

export function MyMenusView({
  profile,
  nickname,
  savedMenus,
  onBackToPlanner,
  onEditSavedMenu,
  onDuplicateMenu,
  onIncrementCookCount,
  onDeleteMenu,
  onImportBackup,
}: MyMenusViewProps) {
  const [selectedTag, setSelectedTag] = useState<string>('全部');
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [emptyImgErr, setEmptyImgErr] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const allTags = Array.from(
    new Set([
      '全部',
      ...FLAVOR_TAG_OPTIONS,
      ...savedMenus.flatMap((m) => m.user_custom.flavorTags || []),
    ])
  );

  const filteredMenus = savedMenus.filter((menu) => {
    const matchesTag =
      selectedTag === '全部' ||
      (menu.user_custom.flavorTags || []).includes(selectedTag);
    const q = searchQuery.trim().toLowerCase();
    const matchesQuery =
      !q ||
      menu.user_custom.customTitle.toLowerCase().includes(q) ||
      menu.original_recipe.title.toLowerCase().includes(q) ||
      menu.user_custom.ingredients.some((i) => i.name.toLowerCase().includes(q));
    return matchesTag && matchesQuery;
  });

  const handleExport = () => {
    const json = exportBackupJson(profile, savedMenus);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `半勺人間_個人菜單備份_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusMessage(`已匯出 ${savedMenus.length} 道個人菜單備份檔（JSON）。`);
  };

  const handleImportFile = async (file: File | null) => {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseBackupJson(text);
      onImportBackup(parsed.savedMenus, parsed.profile);
      setStatusMessage(`已成功匯入 ${parsed.savedMenus.length} 道個人菜單！`);
    } catch (err) {
      setStatusMessage(
        err instanceof Error ? err.message : '匯入失敗，請確認檔案為有效的 JSON 備份檔。'
      );
    }
  };

  const toEditableCandidate = (menu: SavedPersonalMenu): RecipeCandidate => {
    const c = menu.user_custom;
    return {
      id: `saved-${menu.id}`,
      isSavedPersonalMenu: true,
      savedMenuId: menu.id,
      lastModifiedDate: c.lastModifiedDate,
      cookCount: c.cookCount,
      displayTitle: c.customTitle,
      totalMinutes: c.totalMinutes || 20,
      skillLevelLabel: '我的私房版本',
      matchedMoods: c.flavorTags || [],
      matchedRequirements: [],
      expiringUsed: [],
      originalRecipe: menu.original_recipe,
      ingredientsAtHome: c.ingredients.filter((i) => i.inFridge),
      itemsToBuy: c.itemsToBuy || [],
      portionAndStapleNote: c.portionAndStapleNote || '',
      steps: c.steps,
      personalAdjustments: c.personalAdjustments || [],
      customNotes: c.nextTimeNote,
      saltiness: c.saltiness,
      spiciness: c.spiciness,
      flavorTags: c.flavorTags,
    };
  };

  return (
    <section className="max-w-4xl mx-auto space-y-6">
      {/* Header & JSON Backup Controls */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <button
            type="button"
            onClick={onBackToPlanner}
            className="min-h-[40px] inline-flex items-center gap-1.5 text-sm font-semibold text-[#1B6B4A] hover:underline"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>回到今晚食材盤點</span>
          </button>
          <h1 className="font-serif text-2xl sm:text-3xl font-bold text-[#181A18]">
            {nickname}的個人菜單收藏庫
          </h1>
          <p className="text-sm text-[#575B56]">
            資料存於本機瀏覽器。下次盤點冰箱時，會優先從這裡比對你的拿手菜。
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExport}
            className="min-h-[46px] px-3.5 rounded-2xl bg-white border border-[#181A18]/12 hover:border-[#1B6B4A] text-sm font-semibold text-[#181A18] inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-4 h-4 text-[#1B6B4A]" />
            <span>匯出 JSON</span>
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[46px] px-3.5 rounded-2xl bg-white border border-[#181A18]/12 hover:border-[#1B6B4A] text-sm font-semibold text-[#181A18] inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Upload className="w-4 h-4 text-[#1B6B4A]" />
            <span>匯入備份</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              void handleImportFile(e.target.files?.[0] || null);
              e.target.value = '';
            }}
          />
        </div>
      </div>

      {statusMessage && (
        <div className="bg-[#1B6B4A]/10 text-[#145339] rounded-2xl px-4 py-3 text-sm font-medium flex items-center justify-between gap-2">
          <span>{statusMessage}</span>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            className="text-xs underline shrink-0"
          >
            關閉
          </button>
        </div>
      )}

      {/* Search & Tag Filter */}
      {savedMenus.length > 0 && (
        <div className="space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-[#575B56] absolute left-4 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="搜尋菜名、原食譜或食材..."
              className="w-full min-h-[48px] pl-11 pr-4 rounded-2xl bg-white border border-[#181A18]/12 text-base text-[#181A18] focus:border-[#1B6B4A] focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
            {allTags.map((tag) => {
              const active = selectedTag === tag;
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setSelectedTag(tag)}
                  className={`min-h-[40px] px-3.5 rounded-full text-sm font-medium border whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'bg-[#1B6B4A] text-white border-[#1B6B4A]'
                      : 'bg-white text-[#575B56] border-[#181A18]/12 hover:border-[#1B6B4A]/50'
                  }`}
                >
                  {tag}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Empty State */}
      {savedMenus.length === 0 ? (
        <div className="bg-white rounded-3xl border border-[#181A18]/10 overflow-hidden">
          <div className="h-52 sm:h-60 bg-[#F2F1EC] relative">
            {!emptyImgErr && (
              <img
                src="/src/assets/images/empty_menu_cookbook_1797225367742.jpg"
                alt="空白的個人手作食譜筆記本"
                referrerPolicy="no-referrer"
                onError={() => setEmptyImgErr(true)}
                className="w-full h-full object-cover"
              />
            )}
          </div>
          <div className="p-6 text-center space-y-3">
            <h2 className="font-serif text-xl font-bold text-[#181A18]">
              你的私房菜單本目前還是空的
            </h2>
            <p className="text-base text-[#575B56] max-w-md mx-auto leading-relaxed">
              先回首頁盤點冰箱推薦幾道真實食譜，點「調整並存成我的菜單」記下全家喜歡的鹹淡與備註，下次就會自動幫你優先配菜。
            </p>
            <button
              type="button"
              onClick={onBackToPlanner}
              className="min-h-[52px] px-6 rounded-2xl bg-[#1B6B4A] hover:bg-[#145339] text-white text-base font-semibold transition-colors"
            >
              回首頁找今晚晚餐
            </button>
          </div>
        </div>
      ) : filteredMenus.length === 0 ? (
        <p className="text-base text-[#575B56] bg-white rounded-3xl border border-[#181A18]/10 p-6 text-center">
          找不到符合「{selectedTag}」或關鍵字的收藏菜單。
        </p>
      ) : (
        <div className="space-y-4">
          {filteredMenus.map((menu) => {
            const c = menu.user_custom;
            const isDeleting = confirmDeleteId === menu.id;
            return (
              <article
                key={menu.id}
                className="bg-white rounded-3xl border border-[#181A18]/10 p-5 sm:p-6 space-y-4"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#575B56] tabular-nums">
                    <span>
                      煮過 {c.cookCount} 次 · 上次修改 {c.lastModifiedDate}
                      {c.flavorTags.length > 0 ? ` · ${c.flavorTags.join(' / ')}` : ''}
                    </span>
                  </div>
                  <h2 className="font-serif text-2xl font-bold text-[#181A18]">
                    {c.customTitle}
                  </h2>
                </div>

                {/* Clear distinction: Public Source vs Personal Adjustments */}
                <div className="bg-[#FAF9F6] rounded-2xl p-3.5 border border-[#181A18]/8 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#575B56]">公開食譜來源</p>
                    <p className="text-sm font-medium text-[#181A18] mt-0.5">
                      {menu.original_recipe.title}
                    </p>
                    <p className="text-xs text-[#575B56]">
                      {menu.original_recipe.sourceSite}
                      {menu.original_recipe.author
                        ? ` · ${menu.original_recipe.author}`
                        : ''}
                    </p>
                  </div>
                  <a
                    href={menu.original_recipe.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[40px] px-3 rounded-xl bg-white border border-[#181A18]/12 text-xs font-semibold text-[#1B6B4A] inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                  >
                    <span>原食譜</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </a>
                </div>

                <div className="space-y-1.5 text-sm text-[#181A18]/90">
                  <p className="font-semibold text-[#181A18]">調整後食材</p>
                  <p className="leading-relaxed">
                    {c.ingredients.map((i) => `${i.name} ${i.amount}`).join('、')}
                  </p>
                </div>

                {(c.personalAdjustments.length > 0 || c.nextTimeNote) && (
                  <div className="bg-[#C2591A]/7 rounded-2xl p-4 border border-[#C2591A]/18 space-y-1.5">
                    <p className="text-xs font-bold text-[#9C4411]">你的私房調整</p>
                    {c.personalAdjustments.map((adj, idx) => (
                      <p key={idx} className="text-sm text-[#181A18]">
                        • {adj}
                      </p>
                    ))}
                    {c.nextTimeNote && (
                      <p className="text-sm text-[#181A18]">
                        下次提醒：{c.nextTimeNote}
                      </p>
                    )}
                  </div>
                )}

                <div className="pt-3 border-t border-[#181A18]/8 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => onEditSavedMenu(toEditableCandidate(menu))}
                    className="min-h-[46px] px-4 rounded-xl bg-[#1B6B4A] hover:bg-[#145339] text-white text-sm font-semibold inline-flex items-center gap-1.5"
                  >
                    <Edit3 className="w-4 h-4" />
                    <span>再次編輯</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDuplicateMenu(menu)}
                    className="min-h-[46px] px-3.5 rounded-xl bg-[#F2F1EC] hover:bg-[#E7E5DC] text-[#181A18] text-sm font-semibold inline-flex items-center gap-1.5"
                  >
                    <CopyPlus className="w-4 h-4" />
                    <span>複製成新版本</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onIncrementCookCount(menu.id)}
                    className="min-h-[46px] px-3.5 rounded-xl bg-[#F2F1EC] hover:bg-[#E7E5DC] text-[#181A18] text-sm font-semibold inline-flex items-center gap-1.5"
                  >
                    <Flame className="w-4 h-4 text-[#C2591A]" />
                    <span>今晚又煮了一次</span>
                  </button>

                  {isDeleting ? (
                    <div className="inline-flex items-center gap-1.5 ml-auto">
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteMenu(menu.id);
                          setConfirmDeleteId(null);
                        }}
                        className="min-h-[46px] px-3.5 rounded-xl bg-[#C2591A] text-white text-sm font-semibold inline-flex items-center gap-1"
                      >
                        <Check className="w-4 h-4" />
                        <span>確認刪除</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="min-h-[46px] px-3 rounded-xl bg-[#F2F1EC] text-sm text-[#575B56]"
                      >
                        取消
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(menu.id)}
                      className="min-h-[46px] px-3 rounded-xl text-[#575B56] hover:text-[#C2591A] text-sm font-medium inline-flex items-center gap-1 ml-auto"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>刪除</span>
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
