import { useRef, useState } from 'react';
import {
  Camera,
  Check,
  Clock,
  ImagePlus,
  Loader2,
  Mic,
  MicOff,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  COOKWARE_OPTIONS,
  CookwareOption,
  DEFAULT_PANTRY_BASICS,
  DinnerPreferences,
  EXTRA_PANTRY_OPTIONS,
  IngredientItem,
  MOOD_OPTIONS,
  MenuRequirement,
  REQUIREMENT_OPTIONS,
  SERVING_SIZE_OPTIONS,
  SHOPPING_MODE_OPTIONS,
} from '../types';

export interface UploadedPhoto {
  id: string;
  previewUrl: string;
  mimeType: string;
  base64Data: string;
}

interface IngredientInputPanelProps {
  nickname: string;
  pantryBasics: string[];
  onChangePantryBasics: (next: string[]) => void;
  ingredients: IngredientItem[];
  onChangeIngredients: (next: IngredientItem[]) => void;
  preferences: DinnerPreferences;
  onChangePreferences: (next: DinnerPreferences) => void;
  onRecommend: () => void;
  isRecommending: boolean;
}

async function compressImageFile(file: File): Promise<UploadedPhoto> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('讀取照片失敗'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('解析照片失敗'));
      img.onload = () => {
        const maxDim = 1100;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('無法處理照片'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        const base64Data = dataUrl.split(',')[1] || '';
        resolve({
          id: `photo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          previewUrl: dataUrl,
          mimeType: 'image/jpeg',
          base64Data,
        });
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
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

export function IngredientInputPanel({
  nickname,
  pantryBasics,
  onChangePantryBasics,
  ingredients,
  onChangeIngredients,
  preferences,
  onChangePreferences,
  onRecommend,
  isRecommending,
}: IngredientInputPanelProps) {
  const [photos, setPhotos] = useState<UploadedPhoto[]>([]);
  const [rawText, setRawText] = useState('');
  const [isParsing, setIsParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [manualInput, setManualInput] = useState('');
  const [showMorePantry, setShowMorePantry] = useState(false);
  const [customPantryInput, setCustomPantryInput] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [speechNotice, setSpeechNotice] = useState<string | null>(null);

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setParseError(null);
    const remainingSlots = Math.max(0, 3 - photos.length);
    const filesToProcess = Array.from(fileList).slice(0, remainingSlots);
    try {
      const compressed = await Promise.all(filesToProcess.map(compressImageFile));
      setPhotos((prev) => [...prev, ...compressed].slice(0, 3));
    } catch {
      setParseError('部分照片無法讀取，請改選 JPG 或 PNG 格式。');
    }
  };

  const handleRemovePhoto = (id: string) => {
    setPhotos((prev) => prev.filter((p) => p.id !== id));
  };

  const handleToggleVoice = () => {
    setSpeechNotice(null);
    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      setSpeechNotice('目前瀏覽器不支援語音輸入，請直接用鍵盤輸入或點鍵盤上的麥克風。');
      return;
    }

    const recognition = new SpeechRec();
    recognition.lang = 'zh-TW';
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      if (transcript.trim()) {
        setRawText((prev) => (prev.trim() ? `${prev.trim()} ${transcript.trim()}` : transcript.trim()));
      }
    };
    recognition.onerror = () => {
      setIsListening(false);
      setSpeechNotice('無法啟動麥克風，請確認瀏覽器權限或改用文字輸入。');
    };
    recognition.onend = () => {
      setIsListening(false);
    };
    recognitionRef.current = recognition;
    setIsListening(true);
    recognition.start();
  };

  const handleParseIngredients = async () => {
    if (photos.length === 0 && !rawText.trim()) {
      setParseError('請先拍 1～3 張冰箱照片，或輸入手邊現有食材。');
      return;
    }

    setIsParsing(true);
    setParseError(null);
    try {
      const res = await fetch('/api/ingredients/parse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          images: photos.map((p) => ({ mimeType: p.mimeType, data: p.base64Data })),
          text: rawText.trim(),
        }),
      });
      const data = (await res.json()) as { items?: IngredientItem[]; error?: string };
      if (!res.ok) {
        throw new Error(data.error || '辨識失敗，請再試一次。');
      }
      const parsedItems = data.items || [];
      if (parsedItems.length === 0) {
        setParseError('沒有辨識出明確食材，你可以直接在下方手動補加。');
        return;
      }

      // Merge with existing confirmed ingredients without duplicating
      const existingMap = new Map<string, IngredientItem>();
      ingredients
        .filter((i) => i.status !== 'removed')
        .forEach((item) => {
          existingMap.set(item.name.trim().toLowerCase(), item);
        });

      for (const item of parsedItems) {
        const key = item.name.trim().toLowerCase();
        const prev = existingMap.get(key);
        if (prev) {
          existingMap.set(key, {
            ...prev,
            quantity: item.quantity || prev.quantity,
            status: item.status === 'expiring' ? 'expiring' : prev.status,
            source: prev.source !== item.source ? 'both' : prev.source,
          });
        } else {
          existingMap.set(key, item);
        }
      }

      onChangeIngredients(Array.from(existingMap.values()));
    } catch (err) {
      setParseError(err instanceof Error ? err.message : '辨識發生錯誤');
    } finally {
      setIsParsing(false);
    }
  };

  const handleCycleIngredientStatus = (id: string) => {
    onChangeIngredients(
      ingredients.map((item) => {
        if (item.id !== id) return item;
        const nextStatus =
          item.status === 'normal'
            ? 'expiring'
            : item.status === 'expiring'
              ? 'removed'
              : 'normal';
        return { ...item, status: nextStatus };
      })
    );
  };

  const handleAddManualIngredient = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = manualInput.trim();
    if (!cleaned) return;
    const exists = ingredients.find(
      (i) => i.name.trim().toLowerCase() === cleaned.toLowerCase()
    );
    if (exists) {
      onChangeIngredients(
        ingredients.map((i) =>
          i.id === exists.id ? { ...i, status: 'normal' } : i
        )
      );
    } else {
      onChangeIngredients([
        ...ingredients,
        {
          id: `manual-${Date.now()}`,
          name: cleaned,
          status: 'normal',
          source: 'manual',
        },
      ]);
    }
    setManualInput('');
  };

  const togglePantryItem = (name: string) => {
    if (pantryBasics.includes(name)) {
      onChangePantryBasics(pantryBasics.filter((p) => p !== name));
    } else {
      onChangePantryBasics([...pantryBasics, name]);
    }
  };

  const handleAddCustomPantry = (e: React.FormEvent) => {
    e.preventDefault();
    const val = customPantryInput.trim();
    if (!val) return;
    if (!pantryBasics.includes(val)) {
      onChangePantryBasics([...pantryBasics, val]);
    }
    setCustomPantryInput('');
  };

  const toggleRequirement = (req: MenuRequirement) => {
    const exists = preferences.requirements.includes(req);
    onChangePreferences({
      ...preferences,
      requirements: exists
        ? preferences.requirements.filter((r) => r !== req)
        : [...preferences.requirements, req],
    });
  };

  const toggleCookware = (tool: CookwareOption) => {
    const current = preferences.cookware || [];
    const exists = current.includes(tool);
    onChangePreferences({
      ...preferences,
      cookware: exists
        ? current.filter((c) => c !== tool)
        : [...current, tool],
    });
  };

  const allPantryChips = Array.from(
    new Set([
      ...DEFAULT_PANTRY_BASICS,
      ...(showMorePantry ? EXTRA_PANTRY_OPTIONS : []),
      ...pantryBasics,
    ])
  );

  const activeIngredientCount = ingredients.filter((i) => i.status !== 'removed').length;

  return (
    <section className="space-y-6">
      {/* 1. Three-in-one Mixed Input Card */}
      <div className="bg-white rounded-3xl border border-[#181A18]/8 p-5 space-y-5">
        <div>
          <h1 className="font-serif text-2xl font-bold text-[#181A18] leading-snug">
            {nickname}，今晚冰箱裡還剩什麼？
          </h1>
          <p className="text-sm text-[#575B56] mt-1">
            拍 1～3 張冰箱照、口語打字或直接用說的都可以，系統會自動合併去重。
          </p>
        </div>

        {/* Photo Capture + Gallery (1-3 photos) */}
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              disabled={photos.length >= 3}
              className="min-h-[52px] px-3.5 rounded-2xl bg-[#F2F1EC] hover:bg-[#E7E5DC] disabled:opacity-50 text-[#181A18] text-base font-medium flex items-center justify-center gap-2 transition-colors"
            >
              <Camera className="w-5 h-5 text-[#1B6B4A] shrink-0" />
              <span className="whitespace-nowrap">相機拍照</span>
            </button>
            <button
              type="button"
              onClick={() => galleryInputRef.current?.click()}
              disabled={photos.length >= 3}
              className="min-h-[52px] px-3.5 rounded-2xl bg-[#F2F1EC] hover:bg-[#E7E5DC] disabled:opacity-50 text-[#181A18] text-base font-medium flex items-center justify-center gap-2 transition-colors"
            >
              <ImagePlus className="w-5 h-5 text-[#1B6B4A] shrink-0" />
              <span className="whitespace-nowrap">相簿選圖 ({photos.length}/3)</span>
            </button>
          </div>

          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              void handleFilesSelected(e.target.files);
              e.target.value = '';
            }}
          />
          <input
            ref={galleryInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              void handleFilesSelected(e.target.files);
              e.target.value = '';
            }}
          />

          {photos.length > 0 && (
            <div className="grid grid-cols-3 gap-2.5">
              {photos.map((photo, idx) => (
                <div
                  key={photo.id}
                  className="relative aspect-square rounded-2xl overflow-hidden bg-[#F2F1EC] border border-[#181A18]/10"
                >
                  <img
                    src={photo.previewUrl}
                    alt={`冰箱食材照片 ${idx + 1}`}
                    className="w-full h-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => handleRemovePhoto(photo.id)}
                    aria-label={`刪除第 ${idx + 1} 張照片`}
                    className="absolute top-1.5 right-1.5 w-8 h-8 rounded-full bg-black/65 text-white flex items-center justify-center"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Spoken / Free Text Input */}
        <div className="space-y-2">
          <div className="relative">
            <textarea
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              rows={3}
              placeholder="例如：半顆高麗菜 兩顆蛋 剩一點絞肉 豆腐快過期"
              className="w-full p-4 pr-14 rounded-2xl bg-[#FAF9F6] border border-[#181A18]/12 text-base text-[#181A18] placeholder:text-[#575B56]/70 focus:border-[#1B6B4A] focus:bg-white focus:outline-none resize-none leading-relaxed"
            />
            <button
              type="button"
              onClick={handleToggleVoice}
              aria-label={isListening ? '停止語音輸入' : '開啟語音口語輸入'}
              className={`absolute right-2.5 bottom-2.5 w-11 h-11 rounded-xl flex items-center justify-center transition-colors ${
                isListening
                  ? 'bg-[#C2591A] text-white'
                  : 'bg-white border border-[#181A18]/12 text-[#181A18] hover:border-[#1B6B4A]'
              }`}
            >
              {isListening ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
            </button>
          </div>
          <div className="flex items-center justify-between gap-2 text-xs text-[#575B56]">
            <span>{isListening ? '正在聆聽中，說完會自動填入...' : '可口語輸入，寫「快過期」會自動優先清掉'}</span>
            {!rawText.trim() && (
              <button
                type="button"
                onClick={() =>
                  setRawText('半顆高麗菜 兩顆蛋 剩一點豬絞肉 板豆腐快過期')
                }
                className="text-[#1B6B4A] font-medium hover:underline whitespace-nowrap shrink-0 py-1"
              >
                帶入範例試試
              </button>
            )}
          </div>
          {speechNotice && <p className="text-xs text-[#C2591A]">{speechNotice}</p>}
        </div>

        {/* Parse & Deduplicate Button */}
        <button
          type="button"
          onClick={handleParseIngredients}
          disabled={isParsing || (photos.length === 0 && !rawText.trim())}
          className="w-full min-h-[52px] rounded-2xl bg-[#181A18] hover:bg-[#2C302C] disabled:bg-[#181A18]/30 text-white text-base font-semibold flex items-center justify-center gap-2 transition-colors"
        >
          {isParsing ? (
            <>
              <Loader2 className="w-5 h-5 animate-spin" />
              <span>正在辨識並合併去重...</span>
            </>
          ) : (
            <>
              <Sparkles className="w-5 h-5" />
              <span>辨識並整理現有食材</span>
            </>
          )}
        </button>

        {parseError && (
          <p className="text-sm text-[#C2591A] bg-[#C2591A]/8 rounded-xl px-3.5 py-2.5">
            {parseError}
          </p>
        )}

        {/* Confirmed Deduplicated Ingredient Capsules */}
        <div className="pt-4 border-t border-[#181A18]/8 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[#181A18]">
                食材確認清單
              </h2>
              <p className="text-xs text-[#575B56] mt-0.5">
                點一下膠囊切換：一般 → 先清掉（快過期）→ 移除
              </p>
            </div>
            {ingredients.length > 0 && (
              <button
                type="button"
                onClick={() => onChangeIngredients([])}
                className="min-h-[40px] px-2.5 text-xs text-[#575B56] hover:text-[#C2591A] flex items-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>清空</span>
              </button>
            )}
          </div>

          {ingredients.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {ingredients.map((item) => {
                const isExpiring = item.status === 'expiring';
                const isRemoved = item.status === 'removed';
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleCycleIngredientStatus(item.id)}
                    className={`min-h-[44px] px-3.5 py-2 rounded-full text-sm font-medium border transition-all flex items-center gap-1.5 ${
                      isExpiring
                        ? 'bg-[#C2591A] text-white border-[#C2591A]'
                        : isRemoved
                          ? 'bg-[#F2F1EC] text-[#575B56]/60 border-transparent line-through'
                          : 'bg-white text-[#181A18] border-[#1B6B4A]/35 hover:border-[#1B6B4A]'
                    }`}
                  >
                    {isExpiring && <Clock className="w-4 h-4 shrink-0" />}
                    <span>
                      {item.name}
                      {item.quantity ? ` ${item.quantity}` : ''}
                    </span>
                    <span
                      className={`text-xs ${
                        isExpiring
                          ? 'text-white/90'
                          : isRemoved
                            ? 'text-[#575B56]/70'
                            : 'text-[#575B56]'
                      }`}
                    >
                      {isExpiring ? '· 先清掉' : isRemoved ? '· 已移除' : ''}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="text-sm text-[#575B56] bg-[#FAF9F6] rounded-2xl px-4 py-3">
              還沒有確認的食材。你可以點上方按鈕辨識照片／文字，或直接在下方補加。
            </p>
          )}

          {/* Manual add missed ingredient */}
          <form onSubmit={handleAddManualIngredient} className="flex gap-2">
            <input
              type="text"
              value={manualInput}
              onChange={(e) => setManualInput(e.target.value)}
              placeholder="手動補加漏掉的食材（例如：洋蔥、杏鮑菇）"
              className="flex-1 min-h-[46px] px-3.5 rounded-xl bg-[#FAF9F6] border border-[#181A18]/12 text-base text-[#181A18] placeholder:text-[#575B56]/70 focus:border-[#1B6B4A] focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              className="min-h-[46px] px-4 rounded-xl bg-[#F2F1EC] hover:bg-[#E7E5DC] text-[#181A18] text-sm font-semibold flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>加入</span>
            </button>
          </form>
        </div>

        {/* Pantry Basics */}
        <div className="pt-4 border-t border-[#181A18]/8 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-[#181A18]">
              家裡常備底味（會自動記住）
            </h2>
            <button
              type="button"
              onClick={() => setShowMorePantry((v) => !v)}
              className="text-xs font-medium text-[#1B6B4A] py-1"
            >
              {showMorePantry ? '收合更多' : '展開更多調味料'}
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {allPantryChips.map((item) => {
              const checked = pantryBasics.includes(item);
              return (
                <button
                  key={item}
                  type="button"
                  onClick={() => togglePantryItem(item)}
                  className={`min-h-[40px] px-3.5 py-1.5 rounded-full text-sm font-medium border transition-colors flex items-center gap-1.5 ${
                    checked
                      ? 'bg-[#1B6B4A]/10 text-[#145339] border-[#1B6B4A]/40'
                      : 'bg-white text-[#575B56] border-[#181A18]/12 hover:border-[#181A18]/30'
                  }`}
                >
                  {checked && <Check className="w-3.5 h-3.5 text-[#1B6B4A]" />}
                  <span>{item}</span>
                </button>
              );
            })}
          </div>
          {showMorePantry && (
            <form onSubmit={handleAddCustomPantry} className="flex gap-2 pt-1">
              <input
                type="text"
                value={customPantryInput}
                onChange={(e) => setCustomPantryInput(e.target.value)}
                placeholder="新增自家常備醬料（例如：剝皮辣椒、味噌）"
                className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-[#FAF9F6] border border-[#181A18]/12 text-sm text-[#181A18] focus:border-[#1B6B4A] focus:bg-white focus:outline-none"
              />
              <button
                type="submit"
                className="min-h-[44px] px-3.5 rounded-xl bg-[#F2F1EC] text-sm font-medium text-[#181A18] whitespace-nowrap"
              >
                新增底味
              </button>
            </form>
          )}
        </div>
      </div>

      {/* 2. Tonight's Dinner Condition Capsules */}
      <div className="bg-white rounded-3xl border border-[#181A18]/8 p-5 space-y-5">
        <h2 className="text-lg font-bold text-[#181A18]">今晚想怎麼煮？</h2>

        {/* Shopping Mode */}
        <div className="space-y-2">
          <p className="text-sm font-medium text-[#575B56]">採買模式（可接受添購項數）</p>
          <div className="grid grid-cols-2 gap-2">
            {SHOPPING_MODE_OPTIONS.map((opt) => {
              const active = preferences.shoppingMode === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() =>
                    onChangePreferences({ ...preferences, shoppingMode: opt.value })
                  }
                  className={`min-h-[48px] px-3 rounded-2xl text-sm font-semibold border transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#1B6B4A] text-white border-[#1B6B4A]'
                      : 'bg-[#FAF9F6] text-[#181A18] border-[#181A18]/10 hover:border-[#1B6B4A]/40'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Available Cookware (Taiwan home cooks favorites, multi-select) */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-medium text-[#575B56]">
              手邊要用的廚具（可複選，未選則不限）
            </p>
            {(preferences.cookware?.length || 0) > 0 && (
              <button
                type="button"
                onClick={() =>
                  onChangePreferences({ ...preferences, cookware: [] })
                }
                className="text-xs font-medium text-[#1B6B4A] hover:underline whitespace-nowrap"
              >
                清除不限
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {COOKWARE_OPTIONS.map((opt) => {
              const active = (preferences.cookware || []).includes(opt.value);
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => toggleCookware(opt.value)}
                  className={`min-h-[44px] px-3.5 py-2 rounded-full text-sm font-medium border transition-colors flex items-center gap-1.5 ${
                    active
                      ? 'bg-[#1B6B4A] text-white border-[#1B6B4A]'
                      : 'bg-[#FAF9F6] text-[#181A18] border-[#181A18]/10 hover:border-[#1B6B4A]/40'
                  }`}
                >
                  {active && <Check className="w-3.5 h-3.5" />}
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Pace */}
        <div className="space-y-2">
          <p className="text-sm font-medium text-[#575B56]">今天節奏</p>
          <div className="grid grid-cols-2 gap-2">
            {[
              { value: 'quick_20' as const, label: '20 分鐘快速一鍋' },
              { value: 'change_flavor' as const, label: '換個風味與煮法' },
            ].map((opt) => {
              const active = preferences.pace === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() =>
                    onChangePreferences({ ...preferences, pace: opt.value })
                  }
                  className={`min-h-[48px] px-3 rounded-2xl text-sm font-semibold border transition-colors ${
                    active
                      ? 'bg-[#1B6B4A] text-white border-[#1B6B4A]'
                      : 'bg-[#FAF9F6] text-[#181A18] border-[#181A18]/10 hover:border-[#1B6B4A]/40'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Servings */}
        <div className="space-y-2">
          <p className="text-sm font-medium text-[#575B56]">份量設定</p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {SERVING_SIZE_OPTIONS.map((opt) => {
              const active = preferences.servings === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() =>
                    onChangePreferences({ ...preferences, servings: opt.value })
                  }
                  className={`min-h-[46px] px-2.5 rounded-2xl text-sm font-semibold border transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#1B6B4A] text-white border-[#1B6B4A]'
                      : 'bg-[#FAF9F6] text-[#181A18] border-[#181A18]/10 hover:border-[#1B6B4A]/40'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Mood */}
        <div className="space-y-2">
          <p className="text-sm font-medium text-[#575B56]">今天的心情</p>
          <div className="flex flex-wrap gap-2">
            {MOOD_OPTIONS.map((opt) => {
              const active = preferences.mood === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() =>
                    onChangePreferences({ ...preferences, mood: opt.value })
                  }
                  className={`min-h-[44px] px-3.5 py-2 rounded-full text-sm font-medium border transition-colors ${
                    active
                      ? 'bg-[#1B6B4A] text-white border-[#1B6B4A]'
                      : 'bg-[#FAF9F6] text-[#181A18] border-[#181A18]/10 hover:border-[#1B6B4A]/40'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Menu Requirements (Multi-select) */}
        <div className="space-y-2">
          <p className="text-sm font-medium text-[#575B56]">菜單要求（可複選）</p>
          <div className="flex flex-wrap gap-2">
            {REQUIREMENT_OPTIONS.map((opt) => {
              const active = preferences.requirements.includes(opt.value);
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => toggleRequirement(opt.value)}
                  className={`min-h-[44px] px-3.5 py-2 rounded-full text-sm font-medium border transition-colors flex items-center gap-1.5 ${
                    active
                      ? 'bg-[#1B6B4A] text-white border-[#1B6B4A]'
                      : 'bg-[#FAF9F6] text-[#181A18] border-[#181A18]/10 hover:border-[#1B6B4A]/40'
                  }`}
                >
                  {active && <Check className="w-3.5 h-3.5" />}
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Primary CTA */}
        <button
          type="button"
          onClick={onRecommend}
          disabled={isRecommending || activeIngredientCount === 0}
          className="w-full min-h-[56px] rounded-2xl bg-[#1B6B4A] hover:bg-[#145339] active:scale-[0.99] disabled:bg-[#181A18]/25 text-white text-base font-bold flex items-center justify-center gap-2 transition-all"
        >
          {isRecommending ? (
            <>
              <Loader2 className="w-5 h-5 animate-spin" />
              <span>正在檢索真實中文食譜...</span>
            </>
          ) : (
            <>
              <Search className="w-5 h-5" />
              <span>
                幫{nickname}找 3 道今晚真實食譜
                {activeIngredientCount > 0 ? `（${activeIngredientCount} 樣食材）` : ''}
              </span>
            </>
          )}
        </button>
      </div>
    </section>
  );
}
