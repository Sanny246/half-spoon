import { useEffect, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  AlertCircle,
  Clock,
  Crosshair,
  ExternalLink,
  Loader2,
  MapPin,
  Navigation,
  ShoppingBag,
} from 'lucide-react';
import {
  BuyItem,
  CommuteRouteResult,
  CommuteStop,
  CommuteTravelMode,
  TRAVEL_MODE_OPTIONS,
} from '../types';

const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string) || '';

interface CommuteShoppingPanelProps {
  itemsToBuy: BuyItem[];
  selectedRecipeTitle?: string;
  initialOrigin: string;
  initialDestination: string;
  initialTravelMode: CommuteTravelMode;
  onSaveRouteDefaults: (origin: string, destination: string, mode: CommuteTravelMode) => void;
}

function RoutePolylineOverlay({
  encodedPolyline,
  originCoords,
  destinationCoords,
  stops,
}: {
  encodedPolyline: string;
  originCoords: { lat: number; lng: number };
  destinationCoords: { lat: number; lng: number };
  stops: CommuteStop[];
}) {
  const map = useMap();
  const geometryLib = useMapsLibrary('geometry');
  const polylineRef = useRef<google.maps.Polyline | null>(null);

  const stopsKey = stops.map((s) => `${s.lat.toFixed(4)},${s.lng.toFixed(4)}`).join('|');
  const originKey = `${originCoords.lat.toFixed(5)},${originCoords.lng.toFixed(5)}`;
  const destKey = `${destinationCoords.lat.toFixed(5)},${destinationCoords.lng.toFixed(5)}`;

  useEffect(() => {
    if (!map) return;

    if (polylineRef.current) {
      polylineRef.current.setMap(null);
      polylineRef.current = null;
    }

    const bounds = new google.maps.LatLngBounds();
    bounds.extend(originCoords);
    bounds.extend(destinationCoords);
    stops.forEach((s) => bounds.extend({ lat: s.lat, lng: s.lng }));

    if (encodedPolyline && geometryLib?.encoding?.decodePath) {
      try {
        const path = geometryLib.encoding.decodePath(encodedPolyline);
        if (path.length > 0) {
          const line = new google.maps.Polyline({
            path,
            strokeColor: '#1B6B4A',
            strokeOpacity: 0.9,
            strokeWeight: 5,
            map,
          });
          polylineRef.current = line;
          path.forEach((pt: google.maps.LatLng) => bounds.extend(pt));
        }
      } catch {
        // Fallback silently if polyline fails to decode
      }
    }

    if (!bounds.isEmpty()) {
      map.fitBounds(bounds, 44);
    }

    return () => {
      if (polylineRef.current) {
        polylineRef.current.setMap(null);
        polylineRef.current = null;
      }
    };
    // Primitive dependency keys prevent infinite re-runs
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, geometryLib, encodedPolyline, originKey, destKey, stopsKey]);

  return null;
}

export function CommuteShoppingPanel({
  itemsToBuy,
  selectedRecipeTitle,
  initialOrigin,
  initialDestination,
  initialTravelMode,
  onSaveRouteDefaults,
}: CommuteShoppingPanelProps) {
  const [origin, setOrigin] = useState(initialOrigin);
  const [originCoords, setOriginCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [destination, setDestination] = useState(initialDestination);
  const [travelMode, setTravelMode] = useState<CommuteTravelMode>(initialTravelMode);

  const [locating, setLocating] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [routeResult, setRouteResult] = useState<CommuteRouteResult | null>(null);
  const [activeStopId, setActiveStopId] = useState<string | null>(null);

  const handleUseCurrentLocation = () => {
    setError(null);
    if (!navigator.geolocation) {
      setError('目前瀏覽器不支援 GPS 定位，請直接輸入公司或捷運站名稱。');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        };
        setOriginCoords(coords);
        setOrigin('目前所在位置（GPS）');
        setLocating(false);
      },
      () => {
        setLocating(false);
        setError('無法取得目前定位，請確認瀏覽器定位權限或手動輸入出發地。');
      },
      { enableHighAccuracy: false, timeout: 8000 }
    );
  };

  const handleSearchCommuteStops = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if ((!origin.trim() && !originCoords) || !destination.trim()) {
      setError('請先填入「出發地」與「回家目的地」。');
      return;
    }

    setLoading(true);
    setError(null);
    setActiveStopId(null);

    onSaveRouteDefaults(
      originCoords ? '' : origin.trim(),
      destination.trim(),
      travelMode
    );

    try {
      const res = await fetch('/api/maps/commute-stops', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          origin: originCoords ? undefined : origin.trim(),
          originCoords,
          destination: destination.trim(),
          travelMode,
          itemsToBuy: itemsToBuy.map((i) => i.name),
        }),
      });

      const data = (await res.json()) as CommuteRouteResult & {
        error?: string;
        code?: string;
      };

      if (res.status === 429 || data.code === 'RESOURCE_EXHAUSTED') {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        throw new Error(data.error || 'Google Maps 查詢額度已達上限，請稍後再試。');
      }

      if (!res.ok) {
        throw new Error(data.error || '無法規劃順路採買路線，請檢查地址後再試。');
      }

      setRouteResult(data);
      if (data.stops?.[0]) {
        setActiveStopId(data.stops[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '規劃路線發生錯誤');
    } finally {
      setLoading(false);
    }
  };

  const selectedStop =
    routeResult?.stops.find((s) => s.id === activeStopId) || null;
  const showBetaTravelWarning =
    travelMode === 'WALK' || travelMode === 'TWO_WHEELER';

  return (
    <section className="bg-white rounded-3xl border border-[#181A18]/10 p-5 sm:p-6 space-y-5">
      <div className="space-y-1.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#1B6B4A]">
          <MapPin className="w-4 h-4" />
          <span>Google Maps 下班順路採買規劃</span>
        </div>
        <h2 className="font-serif text-xl font-bold text-[#181A18]">
          回家順路買齊缺料，少繞遠路
        </h2>
        {itemsToBuy.length > 0 && (
          <div className="bg-[#FAF9F6] rounded-2xl px-4 py-3 border border-[#181A18]/8 text-sm">
            <p className="font-semibold text-[#181A18] flex items-center gap-1.5">
              <ShoppingBag className="w-4 h-4 text-[#1B6B4A] shrink-0" />
              <span>
                本次待補買{selectedRecipeTitle ? `（${selectedRecipeTitle}）` : ''}：
              </span>
            </p>
            <p className="text-[#575B56] mt-1">
              {itemsToBuy.map((i) => `${i.name} ${i.amount}`).join('、')}
            </p>
          </div>
        )}
      </div>

      {/* Commute Inputs */}
      <form onSubmit={handleSearchCommuteStops} className="space-y-3.5">
        <div className="space-y-2">
          <label htmlFor="commute-origin" className="block text-sm font-medium text-[#575B56]">
            出發地（公司、捷運站或目前位置）
          </label>
          <div className="flex gap-2">
            <input
              id="commute-origin"
              type="text"
              value={origin}
              onChange={(e) => {
                setOrigin(e.target.value);
                setOriginCoords(null);
              }}
              placeholder="例如：捷運市政府站、內湖科技園區"
              className="flex-1 min-h-[48px] px-3.5 rounded-2xl bg-[#FAF9F6] border border-[#181A18]/12 text-base text-[#181A18] focus:border-[#1B6B4A] focus:bg-white focus:outline-none"
            />
            <button
              type="button"
              onClick={handleUseCurrentLocation}
              disabled={locating}
              aria-label="使用目前 GPS 定位"
              className="min-h-[48px] px-3.5 rounded-2xl bg-[#F2F1EC] hover:bg-[#E7E5DC] text-sm font-semibold text-[#181A18] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              {locating ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Crosshair className="w-4 h-4 text-[#1B6B4A]" />
              )}
              <span>定位</span>
            </button>
          </div>
        </div>

        <div className="space-y-2">
          <label htmlFor="commute-dest" className="block text-sm font-medium text-[#575B56]">
            回家目的地
          </label>
          <input
            id="commute-dest"
            type="text"
            value={destination}
            onChange={(e) => setDestination(e.target.value)}
            placeholder="例如：捷運新埔站、台北市大安區復興南路二段"
            className="w-full min-h-[48px] px-3.5 rounded-2xl bg-[#FAF9F6] border border-[#181A18]/12 text-base text-[#181A18] focus:border-[#1B6B4A] focus:bg-white focus:outline-none"
          />
        </div>

        <div className="space-y-2">
          <p className="text-sm font-medium text-[#575B56]">交通方式</p>
          <div className="grid grid-cols-4 gap-2">
            {TRAVEL_MODE_OPTIONS.map((opt) => {
              const active = travelMode === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setTravelMode(opt.value)}
                  className={`min-h-[46px] px-2 rounded-2xl text-sm font-semibold border transition-colors whitespace-nowrap ${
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
          {showBetaTravelWarning && (
            <p className="text-xs text-[#575B56] leading-relaxed">
              提醒：Google Maps 步行與機車路線目前為測試版（Beta），部分路段可能未完整標示人行道或機車專用道，請依現場交通標誌行駛。
            </p>
          )}
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full min-h-[52px] rounded-2xl bg-[#181A18] hover:bg-[#2B2F2B] disabled:bg-[#181A18]/30 text-white text-base font-semibold flex items-center justify-center gap-2 transition-colors"
        >
          {loading ? (
            <>
              <Loader2 className="w-5 h-5 animate-spin" />
              <span>正在查詢沿線超市與繞路時間...</span>
            </>
          ) : (
            <>
              <Navigation className="w-5 h-5" />
              <span>查詢順路超市與生鮮採買點</span>
            </>
          )}
        </button>
      </form>

      {error && (
        <div className="flex items-start gap-2 text-sm text-[#C2591A] bg-[#C2591A]/8 rounded-2xl p-3.5">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Real Google Maps Interactive Map + Recommended Stops */}
      {routeResult && (
        <div className="space-y-4 pt-2 border-t border-[#181A18]/8">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-[#575B56]">
            <span>
              原通勤預估約{' '}
              <strong className="text-[#181A18] tabular-nums">
                {routeResult.baselineDurationMinutes} 分鐘
              </strong>
              {' · '}
              {(routeResult.baselineDistanceMeters / 1000).toFixed(1)} 公里
            </span>
            <span>依「營業中優先、繞路最短」排序</span>
          </div>

          {routeResult.fallbackNotice && (
            <p className="text-xs text-[#575B56] bg-[#F2F1EC] rounded-xl px-3.5 py-2">
              {routeResult.fallbackNotice}
            </p>
          )}

          {/* Interactive Google Map */}
          {MAPS_API_KEY && (
            <div className="w-full h-[290px] sm:h-[330px] rounded-2xl overflow-hidden border border-[#181A18]/12 bg-[#F2F1EC]">
              <APIProvider
                apiKey={MAPS_API_KEY}
                language="zh-TW"
                region="TW"
                libraries={['marker', 'geometry']}
              >
                <GoogleMap
                  mapId="DEMO_MAP_ID"
                  defaultCenter={routeResult.originCoords}
                  defaultZoom={13}
                  gestureHandling="greedy"
                  streetViewControl={false}
                  mapTypeControl={false}
                  internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                  className="w-full h-full"
                >
                  <RoutePolylineOverlay
                    encodedPolyline={routeResult.encodedPolyline}
                    originCoords={routeResult.originCoords}
                    destinationCoords={routeResult.destinationCoords}
                    stops={routeResult.stops}
                  />

                  <AdvancedMarker
                    position={routeResult.originCoords}
                    title={`出發地：${routeResult.originLabel}`}
                  >
                    <Pin
                      background="#181A18"
                      borderColor="#FFFFFF"
                      glyphColor="#FFFFFF"
                      glyphText="起"
                    />
                  </AdvancedMarker>

                  <AdvancedMarker
                    position={routeResult.destinationCoords}
                    title={`家：${routeResult.destinationLabel}`}
                  >
                    <Pin
                      background="#1B6B4A"
                      borderColor="#FFFFFF"
                      glyphColor="#FFFFFF"
                      glyphText="家"
                    />
                  </AdvancedMarker>

                  {routeResult.stops.map((stop, idx) => (
                    <AdvancedMarker
                      key={stop.id}
                      position={{ lat: stop.lat, lng: stop.lng }}
                      title={stop.name}
                      onClick={() => setActiveStopId(stop.id)}
                    >
                      <Pin
                        background={activeStopId === stop.id ? '#C2591A' : '#FFFFFF'}
                        borderColor="#C2591A"
                        glyphColor={activeStopId === stop.id ? '#FFFFFF' : '#C2591A'}
                        glyphText={String(idx + 1)}
                        scale={activeStopId === stop.id ? 1.15 : 1}
                      />
                    </AdvancedMarker>
                  ))}

                  {selectedStop && (
                    <InfoWindow
                      position={{ lat: selectedStop.lat, lng: selectedStop.lng }}
                      onCloseClick={() => setActiveStopId(null)}
                      maxWidth={240}
                    >
                      <div className="text-[#181A18] space-y-1 p-0.5">
                        <p className="font-bold text-sm">{selectedStop.name}</p>
                        <p className="text-xs text-[#575B56]">{selectedStop.address}</p>
                        <p className="text-xs font-medium text-[#1B6B4A]">
                          {selectedStop.detourMinutes !== null
                            ? `預估多繞約 ${selectedStop.detourMinutes} 分鐘`
                            : '沿線順路停靠點'}
                        </p>
                      </div>
                    </InfoWindow>
                  )}
                </GoogleMap>
              </APIProvider>
            </div>
          )}

          {/* Recommended 2-3 Supermarket Stop Cards */}
          {routeResult.stops.length > 0 ? (
            <div className="space-y-3">
              {routeResult.stops.map((stop, idx) => {
                const isSelected = activeStopId === stop.id;
                const openLabel =
                  stop.openNow === true
                    ? '營業中'
                    : stop.openNow === false
                      ? '目前休息中'
                      : '營業狀態無法確定';

                return (
                  <div
                    key={stop.id}
                    onClick={() => setActiveStopId(stop.id)}
                    className={`p-4 rounded-2xl border transition-colors cursor-pointer space-y-2.5 ${
                      isSelected
                        ? 'bg-[#FAF9F6] border-[#1B6B4A]'
                        : 'bg-white border-[#181A18]/10 hover:border-[#181A18]/25'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#575B56] tabular-nums">
                          順路推薦 0{idx + 1} ·{' '}
                          <span
                            className={
                              stop.openNow === true
                                ? 'text-[#1B6B4A]'
                                : stop.openNow === false
                                  ? 'text-[#C2591A]'
                                  : 'text-[#575B56]'
                            }
                          >
                            {openLabel}
                          </span>
                        </p>
                        <h3 className="text-base font-bold text-[#181A18] mt-0.5">
                          {stop.name}
                        </h3>
                        <p className="text-sm text-[#575B56] mt-0.5">{stop.address}</p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-sm font-bold text-[#1B6B4A] tabular-nums">
                          {stop.detourMinutes !== null
                            ? `繞路 +${stop.detourMinutes} 分`
                            : '沿線順路'}
                        </p>
                      </div>
                    </div>

                    <p className="text-xs text-[#575B56] flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 shrink-0" />
                      <span>{stop.hoursText}</span>
                    </p>

                    <div className="flex flex-wrap gap-2 pt-1">
                      <a
                        href={stop.navigationUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="flex-1 min-h-[46px] px-4 rounded-xl bg-[#1B6B4A] hover:bg-[#145339] text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                      >
                        <Navigation className="w-4 h-4 shrink-0" />
                        <span>開啟 Google Maps 順路導航</span>
                      </a>
                      {stop.googleMapsUri && (
                        <a
                          href={stop.googleMapsUri}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="min-h-[46px] px-3.5 rounded-xl bg-[#F2F1EC] hover:bg-[#E7E5DC] text-[#181A18] text-sm font-medium inline-flex items-center justify-center gap-1 whitespace-nowrap"
                        >
                          <span>門市資訊</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-sm text-[#575B56] bg-[#FAF9F6] rounded-2xl p-4">
              這條沿線目前查無明顯的連鎖超市資料，建議換個鄰近大路口或捷運站再查詢。
            </p>
          )}
        </div>
      )}
    </section>
  );
}
