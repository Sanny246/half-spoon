import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Loader2,
  RefreshCw,
  UtensilsCrossed,
} from 'lucide-react';
import {
  CommuteTravelMode,
  DinnerPreferences,
  IngredientItem,
  MOOD_OPTIONS,
  MenuRequirement,
  MoodOption,
  REQUIREMENT_OPTIONS,
  RecipeCandidate,
  RecommendResponse,
  SavedPersonalMenu,
  UserProfile,
} from './types';
import {
  formatTodayDate,
  getDisplayName,
  loadPreferences,
  loadProfile,
  loadSavedMenus,
  savePreferences,
  saveProfile,
  saveSavedMenus,
} from './lib/storage';
import { TopPersonalBar } from './components/TopPersonalBar';
import { ProfileSetupModal } from './components/ProfileSetupModal';
import { IngredientInputPanel } from './components/IngredientInputPanel';
import { RecipeCard } from './components/RecipeCard';
import { RecipeEditorDrawer } from './components/RecipeEditorDrawer';
import { CommuteShoppingPanel } from './components/CommuteShoppingPanel';
import { MyMenusView } from './components/MyMenusView';

export default function App() {
  const [profile, setProfile] = useState<UserProfile>(() => loadProfile());
  const [preferences, setPreferences] = useState<DinnerPreferences>(() => loadPreferences());
  const [savedMenus, setSavedMenus] = useState<SavedPersonalMenu[]>(() => loadSavedMenus());

  const [showProfileModal, setShowProfileModal] = useState<boolean>(() => !loadProfile().onboarded);
  const [activeView, setActiveView] = useState<'planner' | 'my_menus'>('planner');

  const [ingredients, setIngredients] = useState<IngredientItem[]>([]);
  const [recommendation, setRecommendation] = useState<RecommendResponse | null>(null);
  const [isRecommending, setIsRecommending] = useState(false);
  const [recommendError, setRecommendError] = useState<string | null>(null);

  // Selected recipe for commute shopping list sync
  const [selectedShoppingRecipeId, setSelectedShoppingRecipeId] = useState<string | null>(null);

  // Editor drawer state
  const [editingTarget, setEditingTarget] = useState<{
    recipe: RecipeCandidate;
    focusSection: 'ingredients' | 'all';
  } | null>(null);

  // Toast feedback
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [heroImgError, setHeroImgError] = useState(false);

  // Tier-1 / Tier-2 Google Maps Demo Key quota banner state
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  const resultsTopRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onQuotaExceeded = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  useEffect(() => {
    saveProfile(profile);
  }, [profile]);

  useEffect(() => {
    savePreferences(preferences);
  }, [preferences]);

  useEffect(() => {
    saveSavedMenus(savedMenus);
  }, [savedMenus]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 4500);
  };

  const displayName = getDisplayName(profile);

  const runRecommendation = async (overridePrefs?: DinnerPreferences) => {
    const activePrefs = overridePrefs || preferences;
    const activeIngredients = ingredients.filter((i) => i.status !== 'removed');
    if (activeIngredients.length === 0) {
      setRecommendError('請先盤點或手動加入至少 1 樣現有食材。');
      return;
    }

    setIsRecommending(true);
    setRecommendError(null);

    try {
      const res = await fetch('/api/recipes/recommend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          profile,
          ingredients: activeIngredients,
          pantryBasics: profile.pantryBasics,
          preferences: activePrefs,
          savedMenus,
        }),
      });
      const data = (await res.json()) as RecommendResponse & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || '檢索真實食譜失敗，請稍後再試。');
      }
      setRecommendation(data);
      const firstWithBuy = data.recipes.find((r) => r.itemsToBuy.length > 0);
      setSelectedShoppingRecipeId(firstWithBuy?.id || data.recipes[0]?.id || null);

      if (window.innerWidth < 1024 && resultsTopRef.current) {
        resultsTopRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    } catch (err) {
      setRecommendError(err instanceof Error ? err.message : '推薦失敗，請稍後再試。');
    } finally {
      setIsRecommending(false);
    }
  };

  // Instant re-search from top switcher bar on results without re-entering ingredients
  const handleQuickMoodSwitch = (mood: MoodOption) => {
    const next = { ...preferences, mood };
    setPreferences(next);
    if (recommendation && !isRecommending) {
      void runRecommendation(next);
    }
  };

  const handleQuickRequirementToggle = (req: MenuRequirement) => {
    const exists = preferences.requirements.includes(req);
    const next: DinnerPreferences = {
      ...preferences,
      requirements: exists
        ? preferences.requirements.filter((r) => r !== req)
        : [...preferences.requirements, req],
    };
    setPreferences(next);
    if (recommendation && !isRecommending) {
      void runRecommendation(next);
    }
  };

  const handleSaveProfile = (updated: Partial<UserProfile>) => {
    setProfile((prev) => ({ ...prev, ...updated }));
    setShowProfileModal(false);
  };

  const handleSaveRouteDefaults = (
    savedOrigin: string,
    savedDestination: string,
    savedTravelMode: CommuteTravelMode
  ) => {
    setProfile((prev) => ({
      ...prev,
      savedOrigin: savedOrigin || prev.savedOrigin,
      savedDestination,
      savedTravelMode,
    }));
  };

  const handleSaveMenu = (
    saved: SavedPersonalMenu,
    updatedCandidate: RecipeCandidate,
    asNewCopy = false
  ) => {
    setSavedMenus((prev) => {
      const existsIdx = prev.findIndex((m) => m.id === saved.id);
      if (existsIdx !== -1 && !asNewCopy) {
        const copy = [...prev];
        copy[existsIdx] = saved;
        return copy;
      }
      return [saved, ...prev];
    });

    // Live-sync edited candidate back into recommendation list & shopping list!
    setRecommendation((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        recipes: prev.recipes.map((r) =>
          r.id === updatedCandidate.id ? updatedCandidate : r
        ),
      };
    });

    if (updatedCandidate.itemsToBuy.length > 0) {
      setSelectedShoppingRecipeId(updatedCandidate.id);
    }

    setEditingTarget(null);
    showToast(
      `${displayName}，已將「${saved.user_custom.customTitle}」存進我的個人菜單！下次盤點食材會優先幫你比對。`
    );
  };

  const handleDuplicateMenu = (menu: SavedPersonalMenu) => {
    const today = formatTodayDate();
    const copy: SavedPersonalMenu = {
      id: `menu-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      original_recipe: menu.original_recipe,
      user_custom: {
        ...menu.user_custom,
        customTitle: `${menu.user_custom.customTitle}（新版本）`,
        cookCount: 0,
        lastModifiedDate: today,
      },
    };
    setSavedMenus((prev) => [copy, ...prev]);
    showToast(`已複製出「${copy.user_custom.customTitle}」，可隨時點再次編輯微調。`);
  };

  const handleIncrementCookCount = (id: string) => {
    const today = formatTodayDate();
    setSavedMenus((prev) =>
      prev.map((m) =>
        m.id === id
          ? {
              ...m,
              user_custom: {
                ...m.user_custom,
                cookCount: (m.user_custom.cookCount || 0) + 1,
                lastModifiedDate: today,
              },
            }
          : m
      )
    );
    showToast(`${displayName}，已幫你記下今晚又煮了一次這道拿手菜！`);
  };

  const handleDeleteMenu = (id: string) => {
    setSavedMenus((prev) => prev.filter((m) => m.id !== id));
    showToast('已從我的個人菜單中移除。');
  };

  const handleImportBackup = (
    importedMenus: SavedPersonalMenu[],
    importedProfile?: Partial<UserProfile>
  ) => {
    setSavedMenus((prev) => {
      const byId = new Map<string, SavedPersonalMenu>();
      prev.forEach((m) => byId.set(m.id, m));
      importedMenus.forEach((m) => byId.set(m.id, m));
      return Array.from(byId.values());
    });
    if (importedProfile) {
      setProfile((prev) => ({
        ...prev,
        nickname: importedProfile.nickname ?? prev.nickname,
        skillLevel: importedProfile.skillLevel ?? prev.skillLevel,
        pantryBasics:
          Array.isArray(importedProfile.pantryBasics) &&
          importedProfile.pantryBasics.length > 0
            ? importedProfile.pantryBasics
            : prev.pantryBasics,
      }));
    }
  };

  // Compute current active shopping list (from selected recipe or union of all recipes with itemsToBuy)
  const activeShoppingContext = useMemo(() => {
    if (!recommendation) return { items: [], recipeTitle: undefined };
    const selected = recommendation.recipes.find(
      (r) => r.id === selectedShoppingRecipeId && r.itemsToBuy.length > 0
    );
    if (selected) {
      return { items: selected.itemsToBuy, recipeTitle: selected.displayTitle };
    }
    const firstWithBuy = recommendation.recipes.find((r) => r.itemsToBuy.length > 0);
    if (firstWithBuy) {
      return { items: firstWithBuy.itemsToBuy, recipeTitle: firstWithBuy.displayTitle };
    }
    return { items: [], recipeTitle: undefined };
  }, [recommendation, selectedShoppingRecipeId]);

  const shouldShowCommutePanel =
    preferences.shoppingMode !== 'zero_buy' || activeShoppingContext.items.length > 0;

  return (
    <div className="min-h-dvh bg-[#FAF9F6] text-[#181A18] flex flex-col">
      {/* Required Google Maps Platform Demo Key Quota Banner */}
      {mapsQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      <TopPersonalBar
        profile={profile}
        savedCount={savedMenus.length}
        activeView={activeView}
        onToggleView={setActiveView}
        onOpenProfileModal={() => setShowProfileModal(true)}
      />

      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-5 left-4 right-4 sm:left-auto sm:right-6 sm:max-w-md z-40 pointer-events-none flex justify-center sm:justify-end">
          <div className="pointer-events-auto bg-[#181A18] text-white px-4 py-3.5 rounded-2xl shadow-xl text-sm font-medium flex items-center gap-2.5">
            <Check className="w-4 h-4 text-[#6EE7B7] shrink-0" />
            <span>{toastMessage}</span>
          </div>
        </div>
      )}

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 py-5 sm:py-8">
        {activeView === 'my_menus' ? (
          <MyMenusView
            profile={profile}
            nickname={displayName}
            savedMenus={savedMenus}
            onBackToPlanner={() => setActiveView('planner')}
            onEditSavedMenu={(candidate) =>
              setEditingTarget({ recipe: candidate, focusSection: 'all' })
            }
            onDuplicateMenu={handleDuplicateMenu}
            onIncrementCookCount={handleIncrementCookCount}
            onDeleteMenu={handleDeleteMenu}
            onImportBackup={handleImportBackup}
          />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Column: Pantry Scan + Conditions */}
            <div className="lg:col-span-5">
              <IngredientInputPanel
                nickname={displayName}
                pantryBasics={profile.pantryBasics}
                onChangePantryBasics={(pantryBasics) =>
                  setProfile((prev) => ({ ...prev, pantryBasics }))
                }
                ingredients={ingredients}
                onChangeIngredients={setIngredients}
                preferences={preferences}
                onChangePreferences={setPreferences}
                onRecommend={() => void runRecommendation()}
                isRecommending={isRecommending}
              />
            </div>

            {/* Right Column: Live Results + Quick Mood/Requirement Switcher + Commute Map */}
            <div ref={resultsTopRef} className="lg:col-span-7 space-y-6">
              {recommendError && (
                <div className="bg-[#C2591A]/8 border border-[#C2591A]/20 text-[#9C4411] rounded-3xl p-4 flex items-start gap-2.5 text-base">
                  <AlertCircle className="w-5 h-5 mt-0.5 shrink-0" />
                  <span>{recommendError}</span>
                </div>
              )}

              {isRecommending && !recommendation && (
                <div className="bg-white rounded-3xl border border-[#181A18]/10 p-8 text-center space-y-3">
                  <Loader2 className="w-8 h-8 animate-spin text-[#1B6B4A] mx-auto" />
                  <p className="font-serif text-xl font-bold text-[#181A18]">
                    正在幫{displayName}檢索真實公開食譜...
                  </p>
                  <p className="text-sm text-[#575B56]">
                    優先比對你的個人菜單，並透過 Google Search 核實愛料理、楊桃美食網等真實中文食譜與連結。
                  </p>
                </div>
              )}

              {!recommendation && !isRecommending && (
                <div className="bg-white rounded-3xl border border-[#181A18]/10 overflow-hidden">
                  <div className="relative h-56 sm:h-64 bg-[#1B6B4A]">
                    {!heroImgError && (
                      <img
                        src="/src/assets/images/taiwan_home_dinner_1797225368085.jpg"
                        alt="熱騰騰的台灣平日家常晚餐餐桌"
                        referrerPolicy="no-referrer"
                        onError={() => setHeroImgError(true)}
                        className="w-full h-full object-cover"
                      />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />
                    <div className="absolute bottom-5 left-5 right-5 text-white space-y-1">
                      <p className="text-xs font-medium text-white/85">
                        真實中文食譜檢索 · 下班順路採買 · 私房菜單收藏
                      </p>
                      <h2 className="font-serif text-2xl sm:text-3xl font-bold leading-snug">
                        下班不煩惱，打開冰箱就開煮
                      </h2>
                    </div>
                  </div>
                  <div className="p-5 sm:p-6 space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
                      <div className="space-y-1">
                        <p className="font-bold text-[#181A18]">01. 真實食譜不瞎編</p>
                        <p className="text-[#575B56] leading-relaxed">
                          每道新菜皆即時檢索公開食譜並附真實網址，依你的廚藝等級調整步驟顆粒度。
                        </p>
                      </div>
                      <div className="space-y-1">
                        <p className="font-bold text-[#181A18]">02. 順路補 1～2 樣</p>
                        <p className="text-[#575B56] leading-relaxed">
                          串聯 Google Maps 查詢回家沿線營業中超市，算好繞路分鐘數與一鍵導航。
                        </p>
                      </div>
                      <div className="space-y-1">
                        <p className="font-bold text-[#181A18]">03. 越煮越懂你家味</p>
                        <p className="text-[#575B56] leading-relaxed">
                          隨時換料、記下少鹽或下次提醒，存成個人菜單後下次優先比對上菜。
                        </p>
                      </div>
                    </div>
                    <div className="pt-3 border-t border-[#181A18]/8 flex items-center gap-2 text-sm text-[#575B56]">
                      <UtensilsCrossed className="w-4 h-4 text-[#1B6B4A] shrink-0" />
                      <span>在左側拍張冰箱照或輸入手邊食材，馬上為你端出 3 道今晚提案。</span>
                    </div>
                  </div>
                </div>
              )}

              {recommendation && (
                <>
                  {/* Instant Mood & Requirement Switcher Bar (Re-search without re-entering ingredients) */}
                  <div className="bg-white rounded-3xl border border-[#181A18]/10 p-4 sm:p-5 space-y-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-bold text-[#181A18]">
                        即時切換心情或要求（免重打食材直接重查）
                      </p>
                      <button
                        type="button"
                        onClick={() => void runRecommendation()}
                        disabled={isRecommending}
                        className="min-h-[38px] px-3 rounded-xl bg-[#F2F1EC] hover:bg-[#E7E5DC] text-xs font-semibold text-[#181A18] inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                      >
                        {isRecommending ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <RefreshCw className="w-3.5 h-3.5" />
                        )}
                        <span>換一批</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
                      {MOOD_OPTIONS.map((opt) => {
                        const active = preferences.mood === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            disabled={isRecommending}
                            onClick={() => handleQuickMoodSwitch(opt.value)}
                            className={`min-h-[40px] px-3.5 rounded-full text-sm font-medium border whitespace-nowrap shrink-0 transition-colors ${
                              active
                                ? 'bg-[#1B6B4A] text-white border-[#1B6B4A]'
                                : 'bg-[#FAF9F6] text-[#181A18] border-[#181A18]/10 hover:border-[#1B6B4A]/50'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
                      {REQUIREMENT_OPTIONS.map((opt) => {
                        const active = preferences.requirements.includes(opt.value);
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            disabled={isRecommending}
                            onClick={() => handleQuickRequirementToggle(opt.value)}
                            className={`min-h-[38px] px-3 rounded-full text-xs font-semibold border whitespace-nowrap shrink-0 transition-colors inline-flex items-center gap-1 ${
                              active
                                ? 'bg-[#181A18] text-white border-[#181A18]'
                                : 'bg-white text-[#575B56] border-[#181A18]/12 hover:border-[#181A18]/35'
                            }`}
                          >
                            {active && <Check className="w-3 h-3" />}
                            <span>{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Personalized Greeting */}
                  <div className="bg-[#1B6B4A]/8 rounded-3xl px-5 py-4 border border-[#1B6B4A]/15 flex items-center justify-between gap-3">
                    <p className="text-base font-medium text-[#145339] leading-relaxed">
                      {recommendation.greeting}
                    </p>
                    {isRecommending && (
                      <Loader2 className="w-5 h-5 animate-spin text-[#1B6B4A] shrink-0" />
                    )}
                  </div>

                  {/* 3 Candidate Recipe Cards */}
                  <div className="space-y-5">
                    {recommendation.recipes.map((recipe, idx) => (
                      <RecipeCard
                        key={recipe.id}
                        recipe={recipe}
                        index={idx}
                        onOpenEditor={(rec, focus = 'all') =>
                          setEditingTarget({ recipe: rec, focusSection: focus })
                        }
                        onSelectForShopping={(rec) => setSelectedShoppingRecipeId(rec.id)}
                        isSelectedForShopping={selectedShoppingRecipeId === recipe.id}
                      />
                    ))}
                  </div>

                  {/* Commute Supermarket Shopping Route (Google Maps) */}
                  {shouldShowCommutePanel && (
                    <CommuteShoppingPanel
                      itemsToBuy={activeShoppingContext.items}
                      selectedRecipeTitle={activeShoppingContext.recipeTitle}
                      initialOrigin={profile.savedOrigin}
                      initialDestination={profile.savedDestination}
                      initialTravelMode={profile.savedTravelMode}
                      onSaveRouteDefaults={handleSaveRouteDefaults}
                    />
                  )}
                </>
              )}

              {/* Always allow accessing commute map directly when user allows shopping even before recipes */}
              {!recommendation && preferences.shoppingMode !== 'zero_buy' && (
                <CommuteShoppingPanel
                  itemsToBuy={[]}
                  initialOrigin={profile.savedOrigin}
                  initialDestination={profile.savedDestination}
                  initialTravelMode={profile.savedTravelMode}
                  onSaveRouteDefaults={handleSaveRouteDefaults}
                />
              )}
            </div>
          </div>
        )}
      </main>

      <footer className="max-w-6xl w-full mx-auto px-4 py-6 text-xs text-[#575B56] border-t border-[#181A18]/8 mt-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
        <span>半勺人間 · 公開食譜皆附原出處連結，個人調整與收藏僅存於本機瀏覽器。</span>
        <span>地圖與路線資訊由 Google Maps Platform 提供。</span>
      </footer>

      {/* Profile Setup Modal */}
      {showProfileModal && (
        <ProfileSetupModal
          profile={profile}
          isFirstVisit={!profile.onboarded}
          onSave={handleSaveProfile}
          onClose={() => setShowProfileModal(false)}
        />
      )}

      {/* Participatory Recipe Editor Drawer */}
      {editingTarget && (
        <RecipeEditorDrawer
          recipe={editingTarget.recipe}
          focusSection={editingTarget.focusSection}
          availableIngredients={ingredients
            .filter((i) => i.status !== 'removed')
            .map((i) => i.name)}
          pantryBasics={profile.pantryBasics}
          skillLevel={profile.skillLevel}
          nickname={displayName}
          onClose={() => setEditingTarget(null)}
          onSaveMenu={handleSaveMenu}
        />
      )}
    </div>
  );
}
