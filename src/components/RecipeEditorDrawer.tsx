import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  Check,
  CopyPlus,
  Loader2,
  Mic,
  MicOff,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import {
  BuyItem,
  FLAVOR_TAG_OPTIONS,
  RecipeCandidate,
  RecipeIngredient,
  SaltinessLevel,
  SavedPersonalMenu,
  SkillLevel,
  SpicinessLevel,
  SubstituteSuggestion,
} from '../types';
import { formatTodayDate } from '../lib/storage';

interface RecipeEditorDrawerProps {
  recipe: RecipeCandidate;
  focusSection?: 'ingredients' | 'all';
  availableIngredients: string[];
  pantryBasics: string[];
  skillLevel: SkillLevel;
  nickname: string;
  onClose: () => void;
  onSaveMenu: (saved: SavedPersonalMenu, updatedCandidate: RecipeCandidate, asNewCopy?: boolean) => void;
}

const SALT_LABELS: Record<SaltinessLevel, { label: string; reminder: string }> = {
  light: {
    label: '清淡',
    reminder: '鹹度調整（清淡）：醬油膏／鹽巴減量 1/3，起鍋前試味再微調。',
  },
  medium: {
    label: '適中',
    reminder: '',
  },
  heavy: {
    label: '偏重',
    reminder: '鹹度調整（偏重下飯）：可酌量多加 1 小匙醬油膏或豆瓣醬提香。',
  },
};

const SPICE_LABELS: Record<SpicinessLevel, { label: string; reminder: string }> = {
  none: {
    label: '不辣',
    reminder: '辣度調整（不辣）：省略辣椒與辣豆瓣，改以蒜末與白胡椒提味。',
  },
  mild: {
    label: '微辣',
    reminder: '辣度調整（微辣）：起鍋前加少許辣椒片或滴 2 滴辣油增香。',
  },
  medium: {
    label: '中辣',
    reminder: '辣度調整（中辣）：爆香時加入去籽紅辣椒或 1 小匙辣椒醬同炒。',
  },
};

interface EditableIngredientRow {
  id: string;
  name: string;
  amount: string;
  inFridge: boolean;
  outOfStockSubstitute?: string;
  leftoverTip?: string;
}

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function RecipeEditorDrawer({
  recipe,
  focusSection = 'all',
  availableIngredients,
  pantryBasics,
  skillLevel,
  nickname,
  onClose,
  onSaveMenu,
}: RecipeEditorDrawerProps) {
  const [customTitle, setCustomTitle] = useState(recipe.displayTitle);
  const [flavorTags, setFlavorTags] = useState<string[]>(
    recipe.flavorTags || recipe.matchedMoods.slice(0, 2)
  );
  const [rows, setRows] = useState<EditableIngredientRow[]>(() => {
    const homeRows: EditableIngredientRow[] = recipe.ingredientsAtHome.map((i, idx) => ({
      id: `home-${idx}`,
      name: i.name,
      amount: i.amount,
      inFridge: true,
    }));
    const buyRows: EditableIngredientRow[] = recipe.itemsToBuy.map((b, idx) => ({
      id: `buy-${idx}`,
      name: b.name,
      amount: b.amount,
      inFridge: false,
      outOfStockSubstitute: b.outOfStockSubstitute,
      leftoverTip: b.leftoverTip,
    }));
    return [...homeRows, ...buyRows];
  });

  const [newIngName, setNewIngName] = useState('');
  const [newIngAmount, setNewIngAmount] = useState('');
  const [newIngInFridge, setNewIngInFridge] = useState(true);

  const [saltiness, setSaltiness] = useState<SaltinessLevel>(
    recipe.saltiness ||
      (recipe.matchedRequirements.some((r) => r.includes('少鹽')) ? 'light' : 'medium')
  );
  const [spiciness, setSpiciness] = useState<SpicinessLevel>(recipe.spiciness || 'none');

  const [steps, setSteps] = useState<string[]>(
    recipe.steps.length > 0 ? [...recipe.steps] : ['備妥食材後依序下鍋烹調。']
  );
  const [newStepText, setNewStepText] = useState('');
  const [nextTimeNote, setNextTimeNote] = useState(recipe.customNotes || '');

  // AI Substitute state
  const [subTargetRowId, setSubTargetRowId] = useState<string | null>(null);
  const [subLoading, setSubLoading] = useState(false);
  const [subSuggestions, setSubSuggestions] = useState<SubstituteSuggestion[]>([]);
  const [subError, setSubError] = useState<string | null>(null);

  // Voice note state
  const [isListeningNote, setIsListeningNote] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const ingredientsSectionRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (focusSection === 'ingredients' && ingredientsSectionRef.current) {
      ingredientsSectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [focusSection]);

  const toggleFlavorTag = (tag: string) => {
    setFlavorTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const handleAddRow = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newIngName.trim()) return;
    setRows((prev) => [
      ...prev,
      {
        id: `custom-${Date.now()}`,
        name: newIngName.trim(),
        amount: newIngAmount.trim() || '適量',
        inFridge: newIngInFridge,
        outOfStockSubstitute: newIngInFridge ? undefined : '現場缺貨可視口味改買同類食材',
        leftoverTip: newIngInFridge ? undefined : '剩餘部分冷藏保存，隔天快炒或煮湯用完',
      },
    ]);
    setNewIngName('');
    setNewIngAmount('');
  };

  const handleFindSubstitute = async (row: EditableIngredientRow) => {
    setSubTargetRowId(row.id);
    setSubLoading(true);
    setSubSuggestions([]);
    setSubError(null);
    try {
      const res = await fetch('/api/recipes/substitute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recipeTitle: customTitle || recipe.originalRecipe.title,
          ingredientToReplace: row.name,
          availableIngredients,
          pantryBasics,
          skillLevel,
          nickname,
        }),
      });
      const data = (await res.json()) as {
        suggestions?: SubstituteSuggestion[];
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || '查詢替代品失敗');
      setSubSuggestions(data.suggestions || []);
    } catch (err) {
      setSubError(err instanceof Error ? err.message : '查詢替代品時發生錯誤');
    } finally {
      setSubLoading(false);
    }
  };

  const applySubstitute = (rowId: string, sub: SubstituteSuggestion) => {
    setRows((prev) =>
      prev.map((r) =>
        r.id === rowId
          ? {
              ...r,
              name: sub.substitute,
              inFridge: sub.inFridge,
            }
          : r
      )
    );
    if (sub.cookingTip) {
      setNextTimeNote((prev) =>
        prev.trim()
          ? `${prev.trim()}\n替換「${sub.substitute}」：${sub.cookingTip}`
          : `替換「${sub.substitute}」：${sub.cookingTip}`
      );
    }
    setSubTargetRowId(null);
    setSubSuggestions([]);
  };

  const moveStep = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= steps.length) return;
    const copy = [...steps];
    const tmp = copy[idx];
    copy[idx] = copy[target];
    copy[target] = tmp;
    setSteps(copy);
  };

  const handleToggleVoiceNote = () => {
    if (isListeningNote && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListeningNote(false);
      return;
    }
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) return;

    const recognition = new SpeechRec();
    recognition.lang = 'zh-TW';
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      if (transcript.trim()) {
        setNextTimeNote((prev) =>
          prev.trim() ? `${prev.trim()} ${transcript.trim()}` : transcript.trim()
        );
      }
    };
    recognition.onerror = () => setIsListeningNote(false);
    recognition.onend = () => setIsListeningNote(false);
    recognitionRef.current = recognition;
    setIsListeningNote(true);
    recognition.start();
  };

  const buildAdjustments = (): string[] => {
    const base = recipe.personalAdjustments.filter(
      (line) => !line.startsWith('鹹度調整') && !line.startsWith('辣度調整')
    );
    const list: string[] = [];
    if (SALT_LABELS[saltiness].reminder) list.push(SALT_LABELS[saltiness].reminder);
    if (SPICE_LABELS[spiciness].reminder) list.push(SPICE_LABELS[spiciness].reminder);
    return [...list, ...base];
  };

  const handleSave = (asNewCopy = false) => {
    const homeIngredients: RecipeIngredient[] = rows
      .filter((r) => r.inFridge && r.name.trim())
      .map((r) => ({ name: r.name.trim(), amount: r.amount.trim() || '適量', inFridge: true }));

    const allIngredients: RecipeIngredient[] = rows
      .filter((r) => r.name.trim())
      .map((r) => ({
        name: r.name.trim(),
        amount: r.amount.trim() || '適量',
        inFridge: r.inFridge,
      }));

    const buyItems: BuyItem[] = rows
      .filter((r) => !r.inFridge && r.name.trim())
      .map((r) => ({
        name: r.name.trim(),
        amount: r.amount.trim() || '1 份',
        outOfStockSubstitute: r.outOfStockSubstitute || '現場缺貨可改買同類食材替代',
        leftoverTip: r.leftoverTip || '剩餘部分冷藏保存，隔天煮湯或炒菜用完',
      }));

    const adjustments = buildAdjustments();
    const cleanedSteps = steps.map((s) => s.trim()).filter(Boolean);
    const today = formatTodayDate();
    const menuId =
      !asNewCopy && recipe.savedMenuId
        ? recipe.savedMenuId
        : `menu-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    const savedMenu: SavedPersonalMenu = {
      id: menuId,
      original_recipe: recipe.originalRecipe,
      user_custom: {
        customTitle: customTitle.trim() || recipe.originalRecipe.title,
        flavorTags,
        ingredients: allIngredients,
        itemsToBuy: buyItems,
        saltiness,
        spiciness,
        personalAdjustments: adjustments,
        steps: cleanedSteps,
        nextTimeNote: nextTimeNote.trim(),
        cookCount: asNewCopy ? 1 : (recipe.cookCount || 0) + 1,
        lastModifiedDate: today,
        totalMinutes: recipe.totalMinutes,
        portionAndStapleNote: recipe.portionAndStapleNote,
      },
    };

    const updatedCandidate: RecipeCandidate = {
      ...recipe,
      isSavedPersonalMenu: true,
      savedMenuId: menuId,
      lastModifiedDate: today,
      cookCount: savedMenu.user_custom.cookCount,
      displayTitle: savedMenu.user_custom.customTitle,
      ingredientsAtHome: homeIngredients,
      itemsToBuy: buyItems,
      steps: cleanedSteps,
      personalAdjustments: adjustments,
      customNotes: nextTimeNote.trim() || undefined,
      saltiness,
      spiciness,
      flavorTags,
    };

    onSaveMenu(savedMenu, updatedCandidate, asNewCopy);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#181A18]/50 backdrop-blur-xs flex items-end lg:items-center justify-center lg:justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="editor-drawer-title"
    >
      <div className="w-full max-w-xl h-[92dvh] lg:h-full bg-[#FAF9F6] rounded-t-3xl lg:rounded-none lg:rounded-l-3xl shadow-2xl flex flex-col overflow-hidden">
        {/* Drawer Header */}
        <div className="px-5 py-4 bg-white border-b border-[#181A18]/8 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2
              id="editor-drawer-title"
              className="font-serif text-xl font-bold text-[#181A18] truncate"
            >
              微調並存成我的菜單
            </h2>
            <p className="text-xs text-[#575B56] truncate mt-0.5">
              保留公開原食譜對照，所有改動只記在你的私房版本
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉編輯抽屜"
            className="w-11 h-11 rounded-full bg-[#F2F1EC] hover:bg-[#E7E5DC] flex items-center justify-center shrink-0"
          >
            <X className="w-5 h-5 text-[#181A18]" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {/* Original Recipe Reference Strip */}
          <div className="bg-white rounded-2xl border border-[#181A18]/10 p-4 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#575B56]">
                公開食譜來源（原比例對照保留）
              </span>
              <a
                href={recipe.originalRecipe.url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs font-semibold text-[#1B6B4A] inline-flex items-center gap-0.5 hover:underline"
              >
                <span>原食譜連結</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </a>
            </div>
            <p className="text-sm font-semibold text-[#181A18]">
              {recipe.originalRecipe.title}
            </p>
            <p className="text-xs text-[#575B56]">
              {recipe.originalRecipe.sourceSite}
              {recipe.originalRecipe.author ? ` · ${recipe.originalRecipe.author}` : ''}
            </p>
          </div>

          {/* 1. Custom Dish Name & Flavor Tags */}
          <div className="space-y-3">
            <label
              htmlFor="custom-dish-title"
              className="block text-base font-bold text-[#181A18]"
            >
              自訂菜名與標籤
            </label>
            <input
              id="custom-dish-title"
              type="text"
              value={customTitle}
              onChange={(e) => setCustomTitle(e.target.value)}
              placeholder="例如：少鹽版豆腐蛋、平日快手高麗菜肉末"
              className="w-full min-h-[50px] px-4 rounded-2xl bg-white border border-[#181A18]/15 text-base font-semibold text-[#181A18] focus:border-[#1B6B4A] focus:outline-none"
            />
            <div className="flex flex-wrap gap-2">
              {FLAVOR_TAG_OPTIONS.map((tag) => {
                const active = flavorTags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleFlavorTag(tag)}
                    className={`min-h-[40px] px-3.5 py-1.5 rounded-full text-sm font-medium border transition-colors flex items-center gap-1 ${
                      active
                        ? 'bg-[#1B6B4A] text-white border-[#1B6B4A]'
                        : 'bg-white text-[#575B56] border-[#181A18]/12 hover:border-[#1B6B4A]/50'
                    }`}
                  >
                    {active && <Check className="w-3.5 h-3.5" />}
                    <span>{tag}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Ingredients & AI Substitution */}
          <div ref={ingredientsSectionRef} className="space-y-3 pt-4 border-t border-[#181A18]/8">
            <div>
              <h3 className="text-base font-bold text-[#181A18]">食材與份量微調</h3>
              <p className="text-xs text-[#575B56] mt-0.5">
                可直接改數量、刪掉不愛的配料、標記「需補買」同步更新採買清單，或點「找替代品」。
              </p>
            </div>

            <div className="space-y-2.5">
              {rows.map((row) => (
                <div
                  key={row.id}
                  className="bg-white rounded-2xl border border-[#181A18]/10 p-3 space-y-2.5"
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={row.name}
                      onChange={(e) =>
                        setRows((prev) =>
                          prev.map((r) =>
                            r.id === row.id ? { ...r, name: e.target.value } : r
                          )
                        )
                      }
                      aria-label="食材名稱"
                      className="flex-1 min-h-[42px] px-3 rounded-xl bg-[#FAF9F6] border border-[#181A18]/10 text-base text-[#181A18] focus:border-[#1B6B4A] focus:bg-white focus:outline-none"
                    />
                    <input
                      type="text"
                      value={row.amount}
                      onChange={(e) =>
                        setRows((prev) =>
                          prev.map((r) =>
                            r.id === row.id ? { ...r, amount: e.target.value } : r
                          )
                        )
                      }
                      aria-label="食材份量"
                      className="w-24 min-h-[42px] px-3 rounded-xl bg-[#FAF9F6] border border-[#181A18]/10 text-sm text-[#181A18] focus:border-[#1B6B4A] focus:bg-white focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setRows((prev) => prev.filter((r) => r.id !== row.id))
                      }
                      aria-label={`刪除 ${row.name}`}
                      className="w-10 h-10 rounded-xl text-[#575B56] hover:text-[#C2591A] hover:bg-[#C2591A]/10 flex items-center justify-center shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setRows((prev) =>
                          prev.map((r) =>
                            r.id === row.id ? { ...r, inFridge: !r.inFridge } : r
                          )
                        )
                      }
                      className={`min-h-[38px] px-3 rounded-full text-xs font-semibold border transition-colors ${
                        row.inFridge
                          ? 'bg-[#1B6B4A]/10 text-[#145339] border-[#1B6B4A]/30'
                          : 'bg-[#C2591A]/10 text-[#9C4411] border-[#C2591A]/30'
                      }`}
                    >
                      {row.inFridge ? '家裡已有（點此改需補買）' : '需順路補買（點此改已有）'}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleFindSubstitute(row)}
                      className="min-h-[38px] px-3 rounded-full bg-[#F2F1EC] hover:bg-[#E7E5DC] text-xs font-semibold text-[#181A18] inline-flex items-center gap-1"
                    >
                      <RefreshCw className="w-3.5 h-3.5 text-[#1B6B4A]" />
                      <span>幫我找替代品</span>
                    </button>
                  </div>

                  {/* AI Substitute Results Inline */}
                  {subTargetRowId === row.id && (
                    <div className="pt-2 border-t border-[#181A18]/8 space-y-2">
                      {subLoading && (
                        <div className="flex items-center gap-2 text-xs text-[#575B56] py-1">
                          <Loader2 className="w-4 h-4 animate-spin text-[#1B6B4A]" />
                          <span>正在比對冰箱現有食材找替代方案...</span>
                        </div>
                      )}
                      {subError && <p className="text-xs text-[#C2591A]">{subError}</p>}
                      {!subLoading && subSuggestions.length > 0 && (
                        <div className="space-y-2">
                          <p className="text-xs font-semibold text-[#575B56]">
                            點一下即可直接替換「{row.name}」：
                          </p>
                          {subSuggestions.map((sub, sIdx) => (
                            <button
                              key={sIdx}
                              type="button"
                              onClick={() => applySubstitute(row.id, sub)}
                              className="w-full text-left p-3 rounded-xl bg-[#FAF9F6] hover:bg-[#1B6B4A]/8 border border-[#181A18]/10 transition-colors space-y-0.5"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-sm font-bold text-[#181A18]">
                                  改用：{sub.substitute}
                                </span>
                                <span className="text-xs font-medium text-[#1B6B4A]">
                                  {sub.inFridge ? '冰箱現有' : '超市好買'}
                                </span>
                              </div>
                              <p className="text-xs text-[#575B56]">{sub.reason}</p>
                              <p className="text-xs text-[#145339]">小撇步：{sub.cookingTip}</p>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Add private ingredient */}
            <form
              onSubmit={handleAddRow}
              className="bg-white rounded-2xl border border-dashed border-[#181A18]/20 p-3 space-y-2.5"
            >
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newIngName}
                  onChange={(e) => setNewIngName(e.target.value)}
                  placeholder="新增私房食材（例如：九層塔、玉米粒）"
                  className="flex-1 min-h-[44px] px-3 rounded-xl bg-[#FAF9F6] border border-[#181A18]/10 text-sm text-[#181A18] focus:border-[#1B6B4A] focus:bg-white focus:outline-none"
                />
                <input
                  type="text"
                  value={newIngAmount}
                  onChange={(e) => setNewIngAmount(e.target.value)}
                  placeholder="份量"
                  className="w-20 min-h-[44px] px-3 rounded-xl bg-[#FAF9F6] border border-[#181A18]/10 text-sm text-[#181A18] focus:border-[#1B6B4A] focus:bg-white focus:outline-none"
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setNewIngInFridge((v) => !v)}
                  className="text-xs font-medium text-[#575B56] py-1"
                >
                  狀態：
                  <span className="font-semibold text-[#181A18]">
                    {newIngInFridge ? '家裡已有' : '列入順路補買'}
                  </span>
                  （點此切換）
                </button>
                <button
                  type="submit"
                  className="min-h-[40px] px-3.5 rounded-xl bg-[#181A18] text-white text-xs font-semibold inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>新增食材</span>
                </button>
              </div>
            </form>
          </div>

          {/* 3. Quick Seasoning Capsules */}
          <div className="space-y-3 pt-4 border-t border-[#181A18]/8">
            <h3 className="text-base font-bold text-[#181A18]">
              調味快速設定（自動寫入你的私房調整）
            </h3>
            <div className="space-y-3">
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-[#575B56]">鹹度</p>
                <div className="grid grid-cols-3 gap-2">
                  {(['light', 'medium', 'heavy'] as SaltinessLevel[]).map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setSaltiness(lvl)}
                      className={`min-h-[44px] rounded-xl text-sm font-semibold border transition-colors ${
                        saltiness === lvl
                          ? 'bg-[#1B6B4A] text-white border-[#1B6B4A]'
                          : 'bg-white text-[#181A18] border-[#181A18]/12'
                      }`}
                    >
                      {SALT_LABELS[lvl].label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-[#575B56]">辣度</p>
                <div className="grid grid-cols-3 gap-2">
                  {(['none', 'mild', 'medium'] as SpicinessLevel[]).map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setSpiciness(lvl)}
                      className={`min-h-[44px] rounded-xl text-sm font-semibold border transition-colors ${
                        spiciness === lvl
                          ? 'bg-[#1B6B4A] text-white border-[#1B6B4A]'
                          : 'bg-white text-[#181A18] border-[#181A18]/12'
                      }`}
                    >
                      {SPICE_LABELS[lvl].label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* 4. Steps Editing & Reordering */}
          <div className="space-y-3 pt-4 border-t border-[#181A18]/8">
            <h3 className="text-base font-bold text-[#181A18]">步驟微調與順序</h3>
            <div className="space-y-2.5">
              {steps.map((step, idx) => (
                <div
                  key={idx}
                  className="bg-white rounded-2xl border border-[#181A18]/10 p-3 flex items-start gap-2"
                >
                  <span className="w-6 h-6 rounded-full bg-[#F2F1EC] text-xs font-bold tabular-nums flex items-center justify-center shrink-0 mt-2">
                    {idx + 1}
                  </span>
                  <textarea
                    rows={2}
                    value={step}
                    onChange={(e) =>
                      setSteps((prev) =>
                        prev.map((s, sIdx) => (sIdx === idx ? e.target.value : s))
                      )
                    }
                    className="flex-1 p-2 rounded-xl bg-[#FAF9F6] border border-[#181A18]/8 text-sm text-[#181A18] focus:border-[#1B6B4A] focus:bg-white focus:outline-none leading-relaxed"
                  />
                  <div className="flex flex-col gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => moveStep(idx, -1)}
                      disabled={idx === 0}
                      aria-label="步驟上移"
                      className="w-8 h-8 rounded-lg bg-[#F2F1EC] disabled:opacity-35 flex items-center justify-center"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveStep(idx, 1)}
                      disabled={idx === steps.length - 1}
                      aria-label="步驟下移"
                      className="w-8 h-8 rounded-lg bg-[#F2F1EC] disabled:opacity-35 flex items-center justify-center"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setSteps((prev) => prev.filter((_, sIdx) => sIdx !== idx))
                      }
                      disabled={steps.length <= 1}
                      aria-label="刪除此步驟"
                      className="w-8 h-8 rounded-lg text-[#575B56] hover:text-[#C2591A] disabled:opacity-35 flex items-center justify-center"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={newStepText}
                onChange={(e) => setNewStepText(e.target.value)}
                placeholder="新增一條步驟（例如：起鍋前淋一圈米酒熗香）"
                className="flex-1 min-h-[46px] px-3.5 rounded-xl bg-white border border-[#181A18]/12 text-sm text-[#181A18] focus:border-[#1B6B4A] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  if (!newStepText.trim()) return;
                  setSteps((prev) => [...prev, newStepText.trim()]);
                  setNewStepText('');
                }}
                className="min-h-[46px] px-4 rounded-xl bg-[#F2F1EC] hover:bg-[#E7E5DC] text-sm font-semibold text-[#181A18] whitespace-nowrap"
              >
                + 加步驟
              </button>
            </div>
          </div>

          {/* 5. Next-time Personal Note (with Voice Input) */}
          <div className="space-y-2 pt-4 border-t border-[#181A18]/8">
            <label
              htmlFor="next-time-note"
              className="block text-base font-bold text-[#181A18]"
            >
              下次煮的小提醒（口語備註）
            </label>
            <div className="relative">
              <textarea
                id="next-time-note"
                rows={3}
                value={nextTimeNote}
                onChange={(e) => setNextTimeNote(e.target.value)}
                placeholder="例如：起鍋前再淋麻油、家裡鍋子小要分兩次炒、小朋友喜歡勾芡多一點"
                className="w-full p-3.5 pr-14 rounded-2xl bg-white border border-[#181A18]/15 text-base text-[#181A18] focus:border-[#1B6B4A] focus:outline-none leading-relaxed"
              />
              <button
                type="button"
                onClick={handleToggleVoiceNote}
                aria-label="語音輸入小提醒"
                className={`absolute right-2.5 bottom-2.5 w-11 h-11 rounded-xl flex items-center justify-center ${
                  isListeningNote
                    ? 'bg-[#C2591A] text-white'
                    : 'bg-[#F2F1EC] text-[#181A18]'
                }`}
              >
                {isListeningNote ? (
                  <MicOff className="w-5 h-5" />
                ) : (
                  <Mic className="w-5 h-5" />
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Fixed Bottom Save Actions */}
        <div className="p-4 bg-white border-t border-[#181A18]/10 flex flex-col sm:flex-row gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => handleSave(false)}
            className="flex-1 min-h-[54px] px-4 rounded-2xl bg-[#1B6B4A] hover:bg-[#145339] active:scale-[0.99] text-white text-base font-bold flex items-center justify-center gap-2 transition-all"
          >
            <Save className="w-5 h-5" />
            <span>
              {recipe.savedMenuId ? '更新我的個人菜單' : '一鍵存成我的個人菜單'}
            </span>
          </button>
          {recipe.savedMenuId && (
            <button
              type="button"
              onClick={() => handleSave(true)}
              className="min-h-[54px] px-4 rounded-2xl bg-[#F2F1EC] hover:bg-[#E7E5DC] text-[#181A18] text-sm font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <CopyPlus className="w-4 h-4" />
              <span>另存新版本</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
