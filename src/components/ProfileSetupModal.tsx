import { useState } from 'react';
import { Check, X } from 'lucide-react';
import { SKILL_META, SkillLevel, UserProfile } from '../types';

interface ProfileSetupModalProps {
  profile: UserProfile;
  isFirstVisit: boolean;
  onSave: (updated: Partial<UserProfile>) => void;
  onClose: () => void;
}

const SAMPLE_NICKNAMES = ['小琪', '林主廚', '媽咪', '下班戰士'];

export function ProfileSetupModal({
  profile,
  isFirstVisit,
  onSave,
  onClose,
}: ProfileSetupModalProps) {
  const [nickname, setNickname] = useState(profile.nickname);
  const [skillLevel, setSkillLevel] = useState<SkillLevel>(profile.skillLevel);
  const [imgError, setImgError] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      nickname: nickname.trim(),
      skillLevel,
      onboarded: true,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#181A18]/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-modal-title"
    >
      <div className="w-full max-w-lg bg-[#FAF9F6] rounded-t-3xl sm:rounded-3xl overflow-hidden shadow-2xl max-h-[92dvh] flex flex-col">
        <div className="relative h-40 sm:h-44 shrink-0 bg-[#1B6B4A]">
          {!imgError && (
            <img
              src="/src/assets/images/hero_taiwan_kitchen_1797225368352.jpg"
              alt="台灣家庭傍晚廚房備料檯面"
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="w-full h-full object-cover"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/35 to-black/10" />
          {!isFirstVisit && (
            <button
              type="button"
              onClick={onClose}
              aria-label="關閉設定"
              className="absolute top-3 right-3 w-11 h-11 rounded-full bg-black/45 text-white flex items-center justify-center hover:bg-black/65 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          )}
          <div className="absolute bottom-4 left-5 right-5 text-white">
            <h2
              id="profile-modal-title"
              className="font-serif text-2xl font-bold tracking-tight"
            >
              {isFirstVisit ? '歡迎來到《半勺人間》' : '調整稱呼與廚藝等級'}
            </h2>
            <p className="text-sm text-white/90 mt-1">
              設定後會記在本機，每次挑食譜與互動語氣都更合你胃口。
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-5 overflow-y-auto space-y-6">
          <div>
            <label
              htmlFor="nickname-input"
              className="block text-base font-semibold text-[#181A18] mb-2"
            >
              希望怎麼稱呼你？
            </label>
            <input
              id="nickname-input"
              type="text"
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              placeholder="例如：小琪、林主廚、媽咪（未填則稱呼「你」）"
              maxLength={16}
              className="w-full min-h-[52px] px-4 rounded-2xl bg-white border border-[#181A18]/15 text-base text-[#181A18] placeholder:text-[#575B56]/70 focus:border-[#1B6B4A] focus:outline-none"
            />
            <div className="flex flex-wrap gap-2 mt-2.5">
              {SAMPLE_NICKNAMES.map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => setNickname(sample)}
                  className="min-h-[40px] px-3.5 py-1.5 rounded-full bg-[#F2F1EC] hover:bg-[#E7E5DC] text-sm text-[#181A18] transition-colors"
                >
                  {sample}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="text-base font-semibold text-[#181A18] mb-2.5">
              你的廚藝等級（決定挑食譜標準與步驟寫法）
            </p>
            <div className="grid grid-cols-1 gap-2.5">
              {(['beginner', 'experienced', 'chef'] as SkillLevel[]).map((level) => {
                const meta = SKILL_META[level];
                const selected = skillLevel === level;
                return (
                  <button
                    key={level}
                    type="button"
                    onClick={() => setSkillLevel(level)}
                    className={`w-full min-h-[60px] px-4 py-3 rounded-2xl text-left border transition-all flex items-center justify-between gap-3 ${
                      selected
                        ? 'bg-[#1B6B4A] text-white border-[#1B6B4A]'
                        : 'bg-white text-[#181A18] border-[#181A18]/12 hover:border-[#1B6B4A]/50'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-base font-bold">{meta.label}</span>
                        <span
                          className={`text-xs ${
                            selected ? 'text-white/85' : 'text-[#575B56]'
                          }`}
                        >
                          · {meta.toneHint}
                        </span>
                      </div>
                      <p
                        className={`text-sm mt-0.5 ${
                          selected ? 'text-white/90' : 'text-[#575B56]'
                        }`}
                      >
                        {meta.shortDesc}
                      </p>
                    </div>
                    <span
                      className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${
                        selected
                          ? 'bg-white text-[#1B6B4A]'
                          : 'border border-[#181A18]/20'
                      }`}
                    >
                      {selected && <Check className="w-4 h-4 stroke-[2.5]" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="submit"
            className="w-full min-h-[54px] rounded-2xl bg-[#1B6B4A] hover:bg-[#145339] active:scale-[0.99] text-white text-base font-semibold transition-all"
          >
            {isFirstVisit ? '設定完成，開始盤點食材' : '儲存個人設定'}
          </button>
        </form>
      </div>
    </div>
  );
}
