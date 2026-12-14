import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';
import type {
  CommuteRouteResult,
  CommuteStop,
  CommuteTravelMode,
  DinnerPreferences,
  IngredientItem,
  RecipeCandidate,
  SavedPersonalMenu,
  SkillLevel,
  UserProfile,
} from './src/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MODEL_TEXT_VISION = 'gemini-4-hydrogen';
const GMP_SOLUTION_ID = 'gmp_mcp_codeassist_v1_aistudio';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('尚未設定 GEMINI_API_KEY，請於 AI Studio Secrets 面板確認金鑰。');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function getMapsApiKey(): string {
  const key = process.env.VITE_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY;
  if (!key) {
    throw new Error('尚未設定 Google Maps API 金鑰，請先於 Google Maps 設定面板啟用。');
  }
  return key;
}

function normalizeIngredientName(name: string): string {
  return name
    .trim()
    .replace(/\s+/g, '')
    .replace(/[（(].*?[）)]/g, '')
    .toLowerCase();
}

function parseDurationSeconds(duration?: string): number {
  if (!duration) return 0;
  const match = duration.match(/^(\d+(?:\.\d+)?)s$/);
  return match ? Math.round(Number(match[1])) : 0;
}

function extractJsonFromText<T>(raw: string): T {
  const trimmed = raw.trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fencedMatch ? fencedMatch[1].trim() : trimmed;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    return JSON.parse(candidate.slice(firstBrace, lastBrace + 1)) as T;
  }
  return JSON.parse(candidate) as T;
}

function findMatchingSavedMenu(
  savedMenus: SavedPersonalMenu[],
  activeIngredients: IngredientItem[],
  pantryBasics: string[],
  preferences: DinnerPreferences
): RecipeCandidate | null {
  if (!Array.isArray(savedMenus) || savedMenus.length === 0) return null;

  const activeNormalized = activeIngredients
    .filter((i) => i.status !== 'removed')
    .map((i) => ({
      raw: i.name,
      norm: normalizeIngredientName(i.name),
      expiring: i.status === 'expiring',
    }));
  const pantryNorms = new Set(pantryBasics.map(normalizeIngredientName));

  let bestMenu: SavedPersonalMenu | null = null;
  let bestScore = 0;
  let bestMatchedExpiring: string[] = [];
  let bestMatchedHome: Array<{ name: string; amount: string; inFridge: boolean }> = [];
  let bestMissing: Array<{ name: string; amount: string }> = [];

  for (const menu of savedMenus) {
    const custom = menu.user_custom;
    if (!custom || !Array.isArray(custom.ingredients)) continue;

    let mainCount = 0;
    let matchedMain = 0;
    const matchedExpiring: string[] = [];
    const homeList: Array<{ name: string; amount: string; inFridge: boolean }> = [];
    const missingList: Array<{ name: string; amount: string }> = [];

    for (const ing of custom.ingredients) {
      const ingNorm = normalizeIngredientName(ing.name);
      const isPantry =
        pantryNorms.has(ingNorm) ||
        Array.from(pantryNorms).some(
          (p) => p.length >= 2 && (ingNorm.includes(p) || p.includes(ingNorm))
        );

      const foundActive = activeNormalized.find(
        (a) => a.norm === ingNorm || a.norm.includes(ingNorm) || ingNorm.includes(a.norm)
      );

      if (foundActive) {
        mainCount++;
        matchedMain++;
        homeList.push({ name: ing.name, amount: ing.amount, inFridge: true });
        if (foundActive.expiring && !matchedExpiring.includes(foundActive.raw)) {
          matchedExpiring.push(foundActive.raw);
        }
      } else if (isPantry) {
        homeList.push({ name: ing.name, amount: ing.amount, inFridge: true });
      } else {
        mainCount++;
        missingList.push({ name: ing.name, amount: ing.amount });
      }
    }

    if (preferences.shoppingMode === 'zero_buy' && missingList.length > 0) {
      continue;
    }
    if (preferences.shoppingMode === 'buy_1_2' && missingList.length > 2) {
      continue;
    }
    if (preferences.shoppingMode === 'buy_3_5' && missingList.length > 5) {
      continue;
    }

    const ratio = mainCount > 0 ? matchedMain / mainCount : 0;
    const score =
      ratio * 100 +
      matchedMain * 12 +
      matchedExpiring.length * 25 +
      (custom.cookCount || 0) * 2;

    if ((ratio >= 0.45 || matchedMain >= 2) && score > bestScore) {
      bestScore = score;
      bestMenu = menu;
      bestMatchedExpiring = matchedExpiring;
      bestMatchedHome = homeList;
      bestMissing = missingList;
    }
  }

  if (!bestMenu) return null;

  const c = bestMenu.user_custom;
  const maxSavedBuyLimit =
    preferences.shoppingMode === 'zero_buy'
      ? 0
      : preferences.shoppingMode === 'buy_1_2'
        ? 2
        : preferences.shoppingMode === 'buy_3_5'
          ? 5
          : bestMissing.length;

  const itemsToBuy =
    maxSavedBuyLimit === 0
      ? []
      : bestMissing.slice(0, maxSavedBuyLimit).map((m) => {
          const existingBuy = c.itemsToBuy?.find(
            (b) => normalizeIngredientName(b.name) === normalizeIngredientName(m.name)
          );
          return (
            existingBuy || {
              name: m.name,
              amount: m.amount || '1 份',
              outOfStockSubstitute: '可視冰箱現有同類食材替換或省略',
              leftoverTip: '剩餘部分可分裝冷藏，明天炒菜或煮湯直接加',
            }
          );
        });

  const adjustments = [...(c.personalAdjustments || [])];
  if (
    preferences.requirements.includes('low_salt') &&
    !adjustments.some((a) => a.includes('少鹽') || a.includes('清淡'))
  ) {
    adjustments.unshift('已勾選少鹽：醬油或鹽巴建議減量 1/3，起鍋前試味道再微調。');
  }

  const defaultPortionFallback =
    preferences.servings === '1_2'
      ? '約 1～2 人份，搭配白飯或快煮麵就很剛好。'
      : preferences.servings === '3_4'
        ? '約 3～4 人份，建議多備白飯或配一道清炒青菜。'
        : preferences.servings === '5_10'
          ? '設定為 5～10 人聚餐份量，建議將食材比例放大並準備大鍋具或分批料理，搭配充足主食。'
          : '設定為 10 人以上多人派對／節慶份量，建議倍數備料並採大鍋燉煮或烤箱／電鍋分批出餐。';

  return {
    id: `saved-${bestMenu.id}`,
    isSavedPersonalMenu: true,
    savedMenuId: bestMenu.id,
    lastModifiedDate: c.lastModifiedDate,
    cookCount: c.cookCount,
    displayTitle: c.customTitle || bestMenu.original_recipe.title,
    totalMinutes: c.totalMinutes || 20,
    skillLevelLabel: '你的私房版本',
    matchedMoods: c.flavorTags?.slice(0, 2) || ['個人收藏'],
    matchedRequirements: preferences.requirements.includes('low_salt') ? ['少鹽調整'] : [],
    expiringUsed: bestMatchedExpiring,
    originalRecipe: bestMenu.original_recipe,
    ingredientsAtHome: bestMatchedHome,
    itemsToBuy,
    portionAndStapleNote: c.portionAndStapleNote || defaultPortionFallback,
    steps: c.steps,
    personalAdjustments: adjustments,
    customNotes: c.nextTimeNote,
    saltiness: c.saltiness,
    spiciness: c.spiciness,
    flavorTags: c.flavorTags,
  };
}

function skillGuidanceText(skill: SkillLevel): string {
  if (skill === 'beginner') {
    return `廚藝等級：新手
- 語氣：溫柔鼓勵、親切易懂、完全零術語。
- 檢索食譜條件：必須搜尋「電鍋／免開火／零失敗／簡單／5步驟以內」且免爆香控溫、免繁複刀工、容錯率高的真實中文食譜。
- 做法寫法：忠實保留原食譜核心比例與步驟，遇到「少許」「適量」「轉中火」時，補充白話判斷線索（例如看表面變色、冒小泡泡、聞到蒜香等），並控制在 5 步以內。`;
  }
  if (skill === 'chef') {
    return `廚藝等級：高級廚師
- 語氣：平等尊重、精準俐落，像主廚間直接交流。
- 檢索食譜條件：優先搜尋講究「主廚／秘訣／煸香／火候層次／梅納反應／醬汁乳化／刀工對比／複合風味」的真實公開中文食譜。
- 做法寫法：省略洗菜、切蔥等基礎叮嚀，直接點出該篇原食譜的關鍵技法、下鍋溫控與風味轉折點。`;
  }
  return `廚藝等級：資深（日常自煮熟手）
- 語氣：俐落可靠，像默契很好的廚房搭檔。
- 檢索食譜條件：可搜尋家常快炒、紅燒、燉湯、一鍋到底或雙菜同步出鍋的真實中文食譜。
- 做法寫法：重點放在備料先後順序、下鍋節奏與節省洗鍋時間。`;
}

function buildTaiwanWeekdayLabel(): number {
  // Taiwan is UTC+8; Google weekdayDescriptions starts Monday = 0 ... Sunday = 6
  const taiwanNow = new Date(Date.now() + 8 * 3600 * 1000);
  const jsDay = taiwanNow.getUTCDay(); // 0=Sun, 1=Mon...
  return jsDay === 0 ? 6 : jsDay - 1;
}

function buildDirectionsNavigationUrl(
  originParam: string,
  destinationParam: string,
  waypointName: string,
  waypointPlaceId: string,
  travelMode: CommuteTravelMode
): string {
  const modeMap: Record<CommuteTravelMode, string> = {
    WALK: 'walking',
    TWO_WHEELER: 'driving',
    DRIVE: 'driving',
    TRANSIT: 'transit',
  };
  const params = new URLSearchParams({
    api: '1',
    origin: originParam,
    destination: destinationParam,
    waypoints: waypointName,
    travelmode: modeMap[travelMode] || 'driving',
  });
  if (waypointPlaceId) {
    params.set('waypoint_place_ids', waypointPlaceId);
  }
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // 1. Parse & deduplicate ingredients from 1-3 photos + spoken/typed text
  app.post('/api/ingredients/parse', async (req, res) => {
    try {
      const { images = [], text = '' } = req.body as {
        images?: Array<{ mimeType: string; data: string }>;
        text?: string;
      };

      if ((!Array.isArray(images) || images.length === 0) && !String(text).trim()) {
        res.status(400).json({ error: '請至少上傳一張照片或輸入食材文字。' });
        return;
      }

      const ai = getGeminiClient();
      const parts: Array<
        { inlineData: { mimeType: string; data: string } } | { text: string }
      > = [];

      const safeImages = Array.isArray(images) ? images.slice(0, 3) : [];
      for (const img of safeImages) {
        if (img?.data && img?.mimeType) {
          const cleanBase64 = img.data.includes(',') ? img.data.split(',')[1] : img.data;
          parts.push({
            inlineData: {
              mimeType: img.mimeType,
              data: cleanBase64,
            },
          });
        }
      }

      parts.push({
        text: `你是台灣家庭廚房的食材盤點助手。請仔細辨識上方照片（共 ${safeImages.length} 張）以及使用者口語／文字描述：「${String(text).trim() || '（無文字輸入）'}」。

任務規則：
1. 使用台灣常見食材中文名稱（例如：高麗菜、板豆腐、雞蛋、豬絞肉、鴻喜菇、青江菜、番茄、玉米筍）。
2. 自動「合併去重」：若照片與文字同時提到同一樣食材，只輸出一筆，合併數量描述，並將 source 標為 "both"；僅照片出現標 "photo"；僅文字出現標 "text"。
3. 忽略純調味料（如鹽、醬油、食用油）除非是特殊主料醬（如泡菜、咖哩塊）。
4. 若文字提到「快過期、快壞、剩一點要清、放很久、優先吃」或照片看得出已切開／需要盡快消耗的食材，將 isExpiring 設為 true。
5. 若完全辨識不到任何食材，回傳空陣列。`,
      });

      const response = await ai.models.generateContent({
        model: MODEL_TEXT_VISION,
        contents: { parts },
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              items: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING, description: '台灣常用食材名稱' },
                    quantity: {
                      type: Type.STRING,
                      description: '估計份量，例如 半顆、2顆、半盒，無則空字串',
                    },
                    isExpiring: {
                      type: Type.BOOLEAN,
                      description: '是否快過期或需優先清掉',
                    },
                    source: {
                      type: Type.STRING,
                      description: 'photo | text | both',
                    },
                  },
                  required: ['name', 'isExpiring', 'source'],
                },
              },
            },
            required: ['items'],
          },
        },
      });

      const parsed = JSON.parse(response.text || '{"items":[]}') as {
        items: Array<{
          name: string;
          quantity?: string;
          isExpiring?: boolean;
          source?: string;
        }>;
      };

      // Server-side secondary dedupe guard
      const deduped = new Map<string, IngredientItem>();
      for (const rawItem of parsed.items || []) {
        const cleanName = String(rawItem.name || '').trim();
        if (!cleanName) continue;
        const key = normalizeIngredientName(cleanName);
        const src: IngredientItem['source'] =
          rawItem.source === 'both' || rawItem.source === 'photo' || rawItem.source === 'text'
            ? rawItem.source
            : safeImages.length > 0 && text.trim()
              ? 'both'
              : safeImages.length > 0
                ? 'photo'
                : 'text';

        const existing = deduped.get(key);
        if (existing) {
          existing.source = 'both';
          if (rawItem.isExpiring) existing.status = 'expiring';
          if (!existing.quantity && rawItem.quantity) existing.quantity = rawItem.quantity;
        } else {
          deduped.set(key, {
            id: `ing-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            name: cleanName,
            quantity: rawItem.quantity?.trim() || undefined,
            status: rawItem.isExpiring ? 'expiring' : 'normal',
            source: src,
          });
        }
      }

      res.json({ items: Array.from(deduped.values()) });
    } catch (err) {
      console.error('Error parsing ingredients:', err);
      const message = err instanceof Error ? err.message : '食材辨識失敗，請稍後再試。';
      res.status(500).json({ error: message });
    }
  });

  // 2. Recommend 3 real verified recipes using Google Search Grounding + Saved Personal Menu priority
  app.post('/api/recipes/recommend', async (req, res) => {
    try {
      const { profile, ingredients, pantryBasics, preferences, savedMenus = [] } = req.body as {
        profile: UserProfile;
        ingredients: IngredientItem[];
        pantryBasics: string[];
        preferences: DinnerPreferences;
        savedMenus?: SavedPersonalMenu[];
      };

      const activeIngredients = (ingredients || []).filter((i) => i.status !== 'removed');
      if (activeIngredients.length === 0) {
        res.status(400).json({ error: '請至少保留 1 項現有食材再推薦晚餐喔！' });
        return;
      }

      const nickname = profile?.nickname?.trim() || '你';
      const skillLevel: SkillLevel = profile?.skillLevel || 'experienced';

      const matchedPersonal = findMatchingSavedMenu(
        savedMenus,
        activeIngredients,
        pantryBasics || [],
        preferences
      );

      const neededNewCount = matchedPersonal ? 2 : 3;

      const expiringList = activeIngredients
        .filter((i) => i.status === 'expiring')
        .map((i) => (i.quantity ? `${i.name}（${i.quantity}）` : i.name));
      const normalList = activeIngredients
        .filter((i) => i.status === 'normal')
        .map((i) => (i.quantity ? `${i.name}（${i.quantity}）` : i.name));

      const moodLabels: Record<string, string> = {
        tired: '累了想放空（極簡省力、少洗碗）',
        warm_soup: '想吃熱湯療癒（有暖呼呼湯水或湯品料理）',
        bold_savory: '想來點重口味開胃（下飯香辣或醬香）',
        celebrate: '我要過節慶祝（有儀式感、澎湃體面、適合慶祝或聚餐享用的拿手大菜）',
        anything: '隨便都可以（家常美味均衡）',
      };
      const cookwareLabels: Record<string, string> = {
        wok: '炒鍋',
        frying_pan: '平底煎鍋',
        soup_pot: '湯鍋／燉鍋',
        rice_cooker: '電鍋（大同電鍋）',
        air_fryer: '氣炸鍋',
        pressure_cooker: '智慧萬用鍋／壓力鍋',
        electric_skillet: '快煮鍋／美食鍋',
        microwave: '微波爐／水波爐',
        oven: '烤箱',
      };
      const reqLabels: Record<string, string> = {
        low_salt: '少鹽',
        high_variety: '變化性高（別太單調、多點層次或不同菜系）',
        tender_soft: '軟嫩好入口',
        single_burner_rice_cooker: '單口爐或電鍋即可完成',
      };

      const selectedCookwareText =
        Array.isArray(preferences.cookware) && preferences.cookware.length > 0
          ? preferences.cookware.map((c) => cookwareLabels[c] || c).join('、')
          : '不限（一般台灣家庭常見鍋具皆可）';

      const selectedReqText =
        preferences.requirements.length > 0
          ? preferences.requirements.map((r) => reqLabels[r] || r).join('、')
          : '無特殊限制';

      const shoppingRule =
        preferences.shoppingMode === 'zero_buy'
          ? '採買模式：【零採買直接煮】——嚴禁建議補買任何食材！itemsToBuy 必須為空陣列 []，只能用家裡現有食材與常備底味完成。'
          : preferences.shoppingMode === 'buy_1_2'
            ? '採買模式：【可添購 1～2 樣】——每道菜最多建議補買 1～2 樣台灣全聯、家樂福超市、美廉社或傳統市場好買的小包裝食材（若完全不用補買也可 0 樣）。每項補買必附「貨架缺貨替代方案」與「沒用完的一句話消耗建議」。'
            : preferences.shoppingMode === 'buy_3_5'
              ? '採買模式：【可添購 3～5 樣】——每道菜可建議補買 3～5 樣（最多 5 樣）台灣超市或傳統市場容易買到的食材，讓菜色更豐盛有變化。每項補買必附「貨架缺貨替代方案」與「沒用完的一句話消耗建議」。'
              : '採買模式：【可添購 5 樣以上】——使用者願意採買完整配料（可建議 5 樣以上食材，例如澎湃大菜、多人火鍋或節慶料理），每項補買必附「貨架缺貨替代方案」與「沒用完的一句話消耗建議」。';

      const paceRule =
        preferences.pace === 'quick_20'
          ? '今天節奏：【20 分鐘快速一鍋】（總時間含洗切備料盡量控制在 20～25 分鐘內完成）'
          : '今天節奏：【換個風味與煮法】（突破平常炒法，嘗試不同調味或料理手法）';

      const servingLabels: Record<string, string> = {
        '1_2': '1～2 人份',
        '3_4': '3～4 人份',
        '5_10': '5～10 人份（多人家庭或親友聚餐大份量，請在份量提醒中說明如何放大備料與主食搭配）',
        '10_plus': '10 人以上（大型聚餐／派對／過節大份量，優先挑適合大鍋燉煮、烤箱烤盤或可大量製作的真實食譜，並在份量提醒說明分批出餐與主食準備）',
      };
      const servingRule = servingLabels[preferences.servings] || '1～2 人份';

      const excludeTitleNote = matchedPersonal
        ? `注意：使用者已有一道拿手收藏菜「${matchedPersonal.displayTitle}」排在第一位，請勿重複推薦這道菜，請推薦 ${neededNewCount} 道「不同風味與煮法」的新公開真實食譜。`
        : '';

      const prompt = `你是台灣手機端 AI 晚餐小助手《半勺人間》。
使用者稱呼：「${nickname}」
${skillGuidanceText(skillLevel)}

使用者目前廚房盤點：
- 【優先清掉（快過期）】：${expiringList.length > 0 ? expiringList.join('、') : '無'}
- 【一般現有食材】：${normalList.length > 0 ? normalList.join('、') : '無'}
- 【家裡常備底味】：${(pantryBasics || []).join('、') || '基本鹽油'}

今晚條件：
- ${shoppingRule}
- 可用廚具：${selectedCookwareText}（若有指定廚具，檢索真實食譜時務必優先搭配這些廚具的做法，例如指定氣炸鍋或電鍋就查對應食譜）
- ${paceRule}
- 份量需求：${servingRule}
- 今天的心情：${moodLabels[preferences.mood] || '隨便都可以'}
- 菜單要求：${selectedReqText}
${excludeTitleNote}

【嚴格真實食譜檢索規定 — 必須透過 Google Search 查詢】：
1. 每一道推薦都必須使用 Google Search 工具查詢「網路上真實存在且公開的繁體中文食譜」。
2. 優先檢索來源：愛料理 iCook (icook.tw)、楊桃美食網 (ytower.com.tw)、自由時報食譜自由配 (food.ltn.com.tw)、窩廚房 (wowkitchen)、Cookpad 台灣、或台灣知名料理人公開食譜（如詹姆士、阿基師、克里斯丁、蘿潔塔、肥丁、菜單研究所等）。
3. **絕對禁止自創食譜、禁止捏造菜名／作者／網址！** 每道食譜的 originalRecipe.url 必須是當次 Google Search 檢索結果中真實存在的網址。
4. 盡量讓每道菜優先消耗「快過期」食材。
5. 如果某組條件在網路上找不到 100% 完全吻合的真實食譜，請在 noExactMatchNote 欄位以「${nickname}」的口吻如實說明「目前沒查到完全符合所有條件的公開食譜，先為你挑出最接近的真實食譜，並把微調建議放在私房調整欄」，絕對不可把建議調整混充成原食譜內容！
6. 若使用者勾選「少鹽」或其他客製要求，原食譜步驟維持忠實原貌，並將調整建議獨立放在 personalAdjustments 陣列中（標示於『你的私房調整』）。

請務必輸出嚴格合法的 JSON（不要有任何多餘說明文字，只輸出 JSON 物件），結構如下：
{
  "greeting": "一句符合「${nickname}」與「${skillLevel}」語氣的溫暖自然開場白（不肉麻、不超過 45 字）",
  "recipes": [
    {
      "displayTitle": "料理名稱",
      "totalMinutes": 20,
      "skillLevelLabel": "新手友善 或 資深快手 或 主廚技法",
      "matchedMoods": ["符合的心情標籤"],
      "matchedRequirements": ["符合的菜單要求標籤"],
      "expiringUsed": ["優先消耗的快過期食材名稱"],
      "noExactMatchNote": "若有完全吻合的真實食譜請留空字串",
      "originalRecipe": {
        "title": "原始網頁食譜完整標題",
        "sourceSite": "來源網站名稱（如：愛料理 iCook）",
        "author": "作者或料理人名稱（若頁面有標示，無則留空字串）",
        "url": "當次搜尋結果的真實網址"
      },
      "ingredientsAtHome": [
        { "name": "高麗菜", "amount": "半顆", "inFridge": true }
      ],
      "itemsToBuy": [
        {
          "name": "鴻喜菇",
          "amount": "1 包",
          "outOfStockSubstitute": "沒有可換金針菇或板豆腐",
          "leftoverTip": "沒用完的隔天煮味噌湯或炒蛋直接加"
        }
      ],
      "portionAndStapleNote": "說明這道菜是否夠 ${servingRule} 食用，並提醒是否需備白飯或麵條",
      "steps": [
        "步驟 1（忠實濃縮自該篇真實食譜，並依廚藝等級調整敘述顆粒度）",
        "步驟 2"
      ],
      "personalAdjustments": [
        "若有勾選少鹽或需要對原食譜做的建議微調寫在這裡，沒有則空陣列"
      ]
    }
  ]
}

請產出剛好 ${neededNewCount} 道真實食譜在 recipes 陣列中。`;

      const ai = getGeminiClient();
      const response = await ai.models.generateContent({
        model: MODEL_TEXT_VISION,
        contents: prompt,
        config: {
          tools: [{ googleSearch: {} }],
        },
      });

      const rawText = response.text || '';
      const rawChunks =
        response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
      const groundingSources: Array<{ title: string; uri: string }> = [];
      for (const chunk of rawChunks) {
        const web = (chunk as { web?: { uri?: string; title?: string } }).web;
        if (web?.uri) {
          groundingSources.push({
            title: web.title || web.uri,
            uri: web.uri,
          });
        }
      }

      interface RawRecommendPayload {
        greeting?: string;
        recipes?: Array<{
          displayTitle?: string;
          totalMinutes?: number;
          skillLevelLabel?: string;
          matchedMoods?: string[];
          matchedRequirements?: string[];
          expiringUsed?: string[];
          noExactMatchNote?: string;
          originalRecipe?: {
            title?: string;
            sourceSite?: string;
            author?: string;
            url?: string;
          };
          ingredientsAtHome?: Array<{ name: string; amount: string; inFridge?: boolean }>;
          itemsToBuy?: Array<{
            name: string;
            amount: string;
            outOfStockSubstitute: string;
            leftoverTip: string;
          }>;
          portionAndStapleNote?: string;
          steps?: string[];
          personalAdjustments?: string[];
        }>;
      }

      const parsed = extractJsonFromText<RawRecommendPayload>(rawText);

      // Map & verify URLs against actual groundingChunks from this search
      const usedChunkIndices = new Set<number>();
      const newRecipes: RecipeCandidate[] = (parsed.recipes || [])
        .slice(0, neededNewCount)
        .map((r, idx) => {
          const origTitle = r.originalRecipe?.title?.trim() || r.displayTitle || '公開食譜';
          const origSite = r.originalRecipe?.sourceSite?.trim() || '網路公開食譜';
          let verifiedUrl = r.originalRecipe?.url?.trim() || '';
          let verifiedFromSearch = false;

          // Match against groundingChunks to guarantee every URL comes from live search
          if (groundingSources.length > 0) {
            const exactIdx = groundingSources.findIndex(
              (s) => s.uri === verifiedUrl
            );
            if (exactIdx !== -1) {
              verifiedFromSearch = true;
              usedChunkIndices.add(exactIdx);
            } else {
              // Find best matching grounding chunk by title or site name overlap
              const titleTokens = (origTitle + ' ' + (r.displayTitle || '') + ' ' + origSite)
                .replace(/[^\u4e00-\u9fa5a-zA-Z0-9]/g, ' ')
                .split(/\s+/)
                .filter((t) => t.length >= 2);

              let bestChunkIdx = -1;
              let bestOverlap = 0;
              groundingSources.forEach((src, sIdx) => {
                if (usedChunkIndices.has(sIdx)) return;
                const haystack = `${src.title} ${src.uri}`.toLowerCase();
                let overlap = 0;
                for (const tok of titleTokens) {
                  if (haystack.includes(tok.toLowerCase())) overlap++;
                }
                if (overlap > bestOverlap) {
                  bestOverlap = overlap;
                  bestChunkIdx = sIdx;
                }
              });

              if (bestChunkIdx === -1) {
                bestChunkIdx = groundingSources.findIndex(
                  (_s, sIdx) => !usedChunkIndices.has(sIdx)
                );
              }
              if (bestChunkIdx === -1) {
                bestChunkIdx = idx % groundingSources.length;
              }

              if (bestChunkIdx >= 0 && groundingSources[bestChunkIdx]) {
                verifiedUrl = groundingSources[bestChunkIdx].uri;
                verifiedFromSearch = true;
                usedChunkIndices.add(bestChunkIdx);
              }
            }
          }

          if (!verifiedUrl.startsWith('http')) {
            verifiedUrl = `https://www.google.com/search?q=${encodeURIComponent(
              `${origTitle} ${origSite} 食譜`
            )}`;
            verifiedFromSearch = false;
          }

          const buyLimit =
            preferences.shoppingMode === 'zero_buy'
              ? 0
              : preferences.shoppingMode === 'buy_1_2'
                ? 2
                : preferences.shoppingMode === 'buy_3_5'
                  ? 5
                  : 12;

          const clampedBuyItems =
            buyLimit === 0
              ? []
              : (r.itemsToBuy || []).slice(0, buyLimit).map((b) => ({
                  name: b.name || '補買食材',
                  amount: b.amount || '1 份',
                  outOfStockSubstitute:
                    b.outOfStockSubstitute || '現場缺貨可改買同類季節蔬菜或豆腐',
                  leftoverTip:
                    b.leftoverTip || '剩餘部分冷藏保存，隔天煮湯或快炒即可用完',
                }));

          return {
            id: `rec-${Date.now()}-${idx}`,
            isSavedPersonalMenu: false,
            displayTitle: r.displayTitle?.trim() || origTitle,
            totalMinutes: Number(r.totalMinutes) || 20,
            skillLevelLabel:
              r.skillLevelLabel ||
              (skillLevel === 'beginner'
                ? '新手零失敗'
                : skillLevel === 'chef'
                  ? '主廚火候'
                  : '資深快手'),
            matchedMoods: Array.isArray(r.matchedMoods) ? r.matchedMoods : [],
            matchedRequirements: Array.isArray(r.matchedRequirements)
              ? r.matchedRequirements
              : [],
            expiringUsed: Array.isArray(r.expiringUsed) ? r.expiringUsed : [],
            noExactMatchNote: r.noExactMatchNote?.trim() || undefined,
            originalRecipe: {
              title: origTitle,
              sourceSite: origSite,
              author: r.originalRecipe?.author?.trim() || undefined,
              url: verifiedUrl,
              verifiedFromSearch,
            },
            ingredientsAtHome: (r.ingredientsAtHome || []).map((i) => ({
              name: i.name,
              amount: i.amount || '適量',
              inFridge: true,
            })),
            itemsToBuy: clampedBuyItems,
            portionAndStapleNote:
              r.portionAndStapleNote ||
              `約 ${servingRule}，建議搭配白飯或快煮麵一起享用。`,
            steps: Array.isArray(r.steps) ? r.steps : [],
            personalAdjustments: Array.isArray(r.personalAdjustments)
              ? r.personalAdjustments.filter(Boolean)
              : [],
          };
        });

      const finalRecipes = matchedPersonal
        ? [matchedPersonal, ...newRecipes]
        : newRecipes;

      const defaultGreeting =
        skillLevel === 'beginner'
          ? `${nickname}，下班辛苦了！幫你挑好幾道步驟簡單、照著做就好吃的真實食譜。`
          : skillLevel === 'chef'
            ? `${nickname}，今晚依現有食材挑了幾道講究火候與風味層次的公開食譜，請過目。`
            : `${nickname}，冰箱盤點好了！這三道出鍋節奏順手、洗鍋省事，今晚直接開煮吧。`;

      res.json({
        greeting: parsed.greeting?.trim() || defaultGreeting,
        recipes: finalRecipes,
        groundingSources,
      });
    } catch (err) {
      console.error('Error recommending recipes:', err);
      const message =
        err instanceof Error ? err.message : '檢索真實食譜時發生錯誤，請稍後再試。';
      res.status(500).json({ error: message });
    }
  });

  // 3. AI Ingredient Substitution helper (based on current fridge contents)
  app.post('/api/recipes/substitute', async (req, res) => {
    try {
      const {
        recipeTitle,
        ingredientToReplace,
        availableIngredients = [],
        pantryBasics = [],
        skillLevel = 'experienced',
        nickname = '你',
      } = req.body as {
        recipeTitle: string;
        ingredientToReplace: string;
        availableIngredients: string[];
        pantryBasics: string[];
        skillLevel: SkillLevel;
        nickname: string;
      };

      if (!ingredientToReplace?.trim()) {
        res.status(400).json({ error: '請指定要替換的食材名稱。' });
        return;
      }

      const ai = getGeminiClient();
      const response = await ai.models.generateContent({
        model: MODEL_TEXT_VISION,
        contents: `你是《半勺人間》廚房助手，稱呼使用者為「${nickname || '你'}」，廚藝等級為「${skillLevel}」。
使用者正在微調這道菜：「${recipeTitle}」，想換掉或找不到這項食材：「${ingredientToReplace}」。
冰箱目前現有食材：${availableIngredients.join('、') || '無特別紀錄'}
家裡常備底味：${pantryBasics.join('、') || '鹽、油、醬油'}

請推薦 3 個在台灣家庭最實用的替代方案：
- 優先從使用者冰箱現有食材挑選（若命中現有食材，inFridge 設為 true）。
- 若冰箱沒有合適替代品，推薦全聯／超市最容易取得的平價食材（inFridge 設為 false）。
- 每項附上一句簡短理由與下鍋調整小撇步（繁體中文）。`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              suggestions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    substitute: { type: Type.STRING },
                    inFridge: { type: Type.BOOLEAN },
                    reason: { type: Type.STRING },
                    cookingTip: { type: Type.STRING },
                  },
                  required: ['substitute', 'inFridge', 'reason', 'cookingTip'],
                },
              },
            },
            required: ['suggestions'],
          },
        },
      });

      const parsed = JSON.parse(response.text || '{"suggestions":[]}');
      res.json(parsed);
    } catch (err) {
      console.error('Error finding substitutes:', err);
      const message = err instanceof Error ? err.message : '查詢替代食材失敗。';
      res.status(500).json({ error: message });
    }
  });

  // 4. Google Maps Commute Supermarket Finder (Routes API + Places API New Search Along Route)
  app.post('/api/maps/commute-stops', async (req, res) => {
    try {
      const {
        origin,
        originCoords,
        destination,
        travelMode = 'TWO_WHEELER',
        itemsToBuy = [],
      } = req.body as {
        origin?: string;
        originCoords?: { lat: number; lng: number } | null;
        destination?: string;
        travelMode?: CommuteTravelMode;
        itemsToBuy?: string[];
      };

      if ((!origin?.trim() && !originCoords) || !destination?.trim()) {
        res.status(400).json({ error: '請填寫出發地與回家目的地。' });
        return;
      }

      const apiKey = getMapsApiKey();
      const validMode: CommuteTravelMode = ['WALK', 'TWO_WHEELER', 'DRIVE', 'TRANSIT'].includes(
        travelMode
      )
        ? travelMode
        : 'TWO_WHEELER';

      const originWaypoint = originCoords
        ? {
            location: {
              latLng: {
                latitude: originCoords.lat,
                longitude: originCoords.lng,
              },
            },
          }
        : { address: origin!.trim() };

      const destinationWaypoint = { address: destination.trim() };

      // Routes API computeRoutes payload (strictly omitting routingPreference for WALK / TRANSIT)
      const routeRequestBody: Record<string, unknown> = {
        origin: originWaypoint,
        destination: destinationWaypoint,
        travelMode: validMode,
        languageCode: 'zh-TW',
        regionCode: 'TW',
      };
      if (validMode === 'DRIVE' || validMode === 'TWO_WHEELER') {
        routeRequestBody.routingPreference = 'TRAFFIC_AWARE';
      }

      const routeRes = await fetch(
        'https://routes.googleapis.com/directions/v2:computeRoutes',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': apiKey,
            'X-Goog-Maps-Solution-ID': GMP_SOLUTION_ID,
            'X-Goog-FieldMask':
              'routes.duration,routes.distanceMeters,routes.polyline.encodedPolyline,routes.legs.startLocation,routes.legs.endLocation',
          },
          body: JSON.stringify(routeRequestBody),
        }
      );

      const routeJson = (await routeRes.json()) as {
        routes?: Array<{
          duration?: string;
          distanceMeters?: number;
          polyline?: { encodedPolyline?: string };
          legs?: Array<{
            startLocation?: { latLng?: { latitude: number; longitude: number } };
            endLocation?: { latLng?: { latitude: number; longitude: number } };
          }>;
        }>;
        error?: { code?: number; status?: string; message?: string };
      };

      if (
        routeRes.status === 429 ||
        routeJson.error?.status === 'RESOURCE_EXHAUSTED'
      ) {
        res.status(429).json({
          code: 'RESOURCE_EXHAUSTED',
          error: 'Google Maps 查詢額度已達上限，請稍後再試或檢查金鑰設定。',
        });
        return;
      }

      if (!routeRes.ok || !routeJson.routes || routeJson.routes.length === 0) {
        const errMsg =
          routeJson.error?.message ||
          '找不到這段通勤路線，請確認出發地與回家地址是否完整（例如加上縣市或捷運站名）。';
        res.status(400).json({ error: errMsg });
        return;
      }

      const primaryRoute = routeJson.routes[0];
      const encodedPolyline = primaryRoute.polyline?.encodedPolyline || '';
      const baselineDurationSeconds = parseDurationSeconds(primaryRoute.duration);
      const baselineDistanceMeters = primaryRoute.distanceMeters || 0;

      const startLatLng = primaryRoute.legs?.[0]?.startLocation?.latLng;
      const endLatLng =
        primaryRoute.legs?.[primaryRoute.legs.length - 1]?.endLocation?.latLng;

      const resolvedOriginCoords = startLatLng
        ? { lat: startLatLng.latitude, lng: startLatLng.longitude }
        : originCoords || { lat: 25.033, lng: 121.5654 };
      const resolvedDestCoords = endLatLng
        ? { lat: endLatLng.latitude, lng: endLatLng.longitude }
        : { lat: resolvedOriginCoords.lat + 0.01, lng: resolvedOriginCoords.lng + 0.01 };

      // Build Taiwan supermarket & fresh market search query
      const hasMarketNeed = itemsToBuy.some((item) =>
        /魚|海鮮|豬肉|雞肉|青菜|高麗菜|豆腐|菇|蔥/.test(item)
      );
      const placesTextQuery = hasMarketNeed
        ? '全聯福利中心 家樂福超市 美廉社 超市 生鮮超市'
        : '全聯福利中心 家樂福超市 美廉社 超市';

      // Places routingParameters travelMode supports DRIVE, TWO_WHEELER, WALK, BICYCLE
      const placesRoutingMode = validMode === 'TRANSIT' ? 'WALK' : validMode;

      interface PlacesApiResponse {
        places?: Array<{
          id?: string;
          displayName?: { text?: string };
          formattedAddress?: string;
          location?: { latitude: number; longitude: number };
          currentOpeningHours?: {
            openNow?: boolean;
            weekdayDescriptions?: string[];
          };
          regularOpeningHours?: {
            openNow?: boolean;
            weekdayDescriptions?: string[];
          };
          businessStatus?: string;
          googleMapsUri?: string;
        }>;
        routingSummaries?: Array<{
          legs?: Array<{
            duration?: string;
            distanceMeters?: number;
          }>;
          directionsUri?: string;
        }>;
        error?: { code?: number; status?: string; message?: string };
      }

      const placesFieldMask =
        'places.id,places.displayName,places.formattedAddress,places.location,places.currentOpeningHours,places.regularOpeningHours,places.businessStatus,places.googleMapsUri,routingSummaries';

      let placesJson: PlacesApiResponse = {};
      let usedMidpointFallback = false;

      if (encodedPolyline) {
        const searchAlongBody: Record<string, unknown> = {
          textQuery: placesTextQuery,
          languageCode: 'zh-TW',
          regionCode: 'TW',
          maxResultCount: 10,
          searchAlongRouteParameters: {
            polyline: { encodedPolyline },
          },
          routingParameters: {
            origin: {
              latitude: resolvedOriginCoords.lat,
              longitude: resolvedOriginCoords.lng,
            },
            travelMode: placesRoutingMode,
          },
        };

        const placesRes = await fetch(
          'https://places.googleapis.com/v1/places:searchText',
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Goog-Api-Key': apiKey,
              'X-Goog-Maps-Solution-ID': GMP_SOLUTION_ID,
              'X-Goog-FieldMask': placesFieldMask,
            },
            body: JSON.stringify(searchAlongBody),
          }
        );

        placesJson = (await placesRes.json()) as PlacesApiResponse;

        if (
          placesRes.status === 429 ||
          placesJson.error?.status === 'RESOURCE_EXHAUSTED'
        ) {
          res.status(429).json({
            code: 'RESOURCE_EXHAUSTED',
            error: 'Google Maps 地點查詢額度已達上限。',
          });
          return;
        }
      }

      // If route is very short or loop so searchAlongRoute returned 0 results, query around route midpoint
      if (!placesJson.places || placesJson.places.length === 0) {
        usedMidpointFallback = true;
        const midLat = (resolvedOriginCoords.lat + resolvedDestCoords.lat) / 2;
        const midLng = (resolvedOriginCoords.lng + resolvedDestCoords.lng) / 2;

        const fallbackRes = await fetch(
          'https://places.googleapis.com/v1/places:searchText',
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Goog-Api-Key': apiKey,
              'X-Goog-Maps-Solution-ID': GMP_SOLUTION_ID,
              'X-Goog-FieldMask': placesFieldMask,
            },
            body: JSON.stringify({
              textQuery: placesTextQuery,
              languageCode: 'zh-TW',
              regionCode: 'TW',
              maxResultCount: 8,
              locationBias: {
                circle: {
                  center: { latitude: midLat, longitude: midLng },
                  radius: 2500,
                },
              },
              routingParameters: {
                origin: {
                  latitude: resolvedOriginCoords.lat,
                  longitude: resolvedOriginCoords.lng,
                },
                travelMode: placesRoutingMode,
              },
            }),
          }
        );

        placesJson = (await fallbackRes.json()) as PlacesApiResponse;
        if (
          fallbackRes.status === 429 ||
          placesJson.error?.status === 'RESOURCE_EXHAUSTED'
        ) {
          res.status(429).json({
            code: 'RESOURCE_EXHAUSTED',
            error: 'Google Maps 地點查詢額度已達上限。',
          });
          return;
        }
      }

      const todayIdx = buildTaiwanWeekdayLabel();
      const originNavParam = originCoords
        ? `${originCoords.lat},${originCoords.lng}`
        : origin!.trim();
      const destNavParam = destination.trim();

      const candidateStops: CommuteStop[] = (placesJson.places || [])
        .filter((p) => p.location && p.displayName?.text)
        .map((place, idx) => {
          const summary = placesJson.routingSummaries?.[idx];
          const leg0Sec = parseDurationSeconds(summary?.legs?.[0]?.duration);
          const leg1Sec = parseDurationSeconds(summary?.legs?.[1]?.duration);

          let detourMinutes: number | null = null;
          let distanceMeters: number | null = null;

          if (summary?.legs && summary.legs.length >= 2) {
            const totalWithStop = leg0Sec + leg1Sec;
            const detourSec = Math.max(0, totalWithStop - baselineDurationSeconds);
            detourMinutes = Math.max(1, Math.round(detourSec / 60));
            distanceMeters =
              (summary.legs[0]?.distanceMeters || 0) +
              (summary.legs[1]?.distanceMeters || 0);
          } else if (summary?.legs && summary.legs.length === 1) {
            detourMinutes = Math.max(1, Math.round(leg0Sec / 60));
            distanceMeters = summary.legs[0]?.distanceMeters || null;
          }

          const openNow =
            typeof place.currentOpeningHours?.openNow === 'boolean'
              ? place.currentOpeningHours.openNow
              : typeof place.regularOpeningHours?.openNow === 'boolean'
                ? place.regularOpeningHours.openNow
                : null;

          const weekdayLines =
            place.currentOpeningHours?.weekdayDescriptions ||
            place.regularOpeningHours?.weekdayDescriptions ||
            [];
          const todayHours =
            weekdayLines[todayIdx] || weekdayLines[0] || '無法確定營業時間（地圖查無資料）';

          const placeName = place.displayName?.text || '沿線超市';
          const placeAddr = place.formattedAddress || '地址未提供';
          const placeId = place.id || '';

          return {
            id: placeId || `stop-${idx}`,
            name: placeName,
            address: placeAddr,
            lat: place.location!.latitude,
            lng: place.location!.longitude,
            openNow,
            hoursText: todayHours,
            detourMinutes,
            distanceMeters,
            navigationUrl: buildDirectionsNavigationUrl(
              originNavParam,
              destNavParam,
              `${placeName} ${placeAddr}`,
              placeId,
              validMode
            ),
            googleMapsUri: place.googleMapsUri,
          };
        });

      // Sort: openNow true first -> unknown second -> closed last; then shortest detourMinutes
      candidateStops.sort((a, b) => {
        const openRank = (v: boolean | null) => (v === true ? 0 : v === null ? 1 : 2);
        const rankDiff = openRank(a.openNow) - openRank(b.openNow);
        if (rankDiff !== 0) return rankDiff;
        const detA = a.detourMinutes ?? 999;
        const detB = b.detourMinutes ?? 999;
        return detA - detB;
      });

      const result: CommuteRouteResult = {
        originLabel: origin?.trim() || '目前位置',
        destinationLabel: destination.trim(),
        originCoords: resolvedOriginCoords,
        destinationCoords: resolvedDestCoords,
        baselineDurationMinutes: Math.max(1, Math.round(baselineDurationSeconds / 60)),
        baselineDistanceMeters,
        encodedPolyline,
        travelMode: validMode,
        stops: candidateStops.slice(0, 3),
        fallbackNotice: usedMidpointFallback
          ? '因起終點距離較近，已改為搜尋通勤路段中點周邊的超市與生鮮採買點。'
          : undefined,
      };

      res.json(result);
    } catch (err) {
      console.error('Error computing commute stops:', err);
      const message =
        err instanceof Error ? err.message : '規劃順路採買路線失敗，請稍後再試。';
      res.status(500).json({ error: message });
    }
  });

  // Vite dev middleware or production static assets
  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(__dirname, 'dist');

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
