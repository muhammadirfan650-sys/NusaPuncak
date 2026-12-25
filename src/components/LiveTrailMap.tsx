import React, { useEffect, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  useAdvancedMarkerRef,
  useMap,
} from '@vis.gl/react-google-maps';
import { LocateFixed } from 'lucide-react';
import { Coordinates, HikingPost, MountainInfo, TrackPoint } from '../types/hiking';
import { TrailPositionStatus } from '../utils/hikingMath';
import { OfflineTopoMap } from './OfflineTopoMap';

interface LiveTrailMapProps {
  mountain: MountainInfo;
  selectedPost: HikingPost | null;
  onSelectPost: (post: HikingPost | null) => void;
  hikerCoords: Coordinates | null;
  recordedPoints: TrackPoint[];
  mapEngine: 'google-terrain' | 'google-satellite' | 'offline-topo';
  isOfflineMode: boolean;
  isDark: boolean;
  isTracking: boolean;
  trailPosition: TrailPositionStatus;
  hikerHeadingDeg: number | null;
  compact?: boolean;
}

interface GmpPolylineInstance {
  setMap: (map: unknown) => void;
}

interface GmpGlobal {
  maps?: {
    Polyline?: new (opts: {
      path: Array<{ lat: number; lng: number }>;
      geodesic: boolean;
      strokeColor: string;
      strokeOpacity: number;
      strokeWeight: number;
      map: unknown;
    }) => GmpPolylineInstance;
  };
}

function getGoogleMaps(): GmpGlobal | undefined {
  return (window as unknown as { google?: GmpGlobal }).google;
}

const TrailPolylines: React.FC<{
  posts: HikingPost[];
  recordedPoints: TrackPoint[];
  mountainCenter: Coordinates;
  hikerCoords: Coordinates | null;
  followGps: boolean;
}> = ({ posts, recordedPoints, mountainCenter, hikerCoords, followGps }) => {
  const map = useMap();
  const routePolylineRef = useRef<GmpPolylineInstance | null>(null);
  const trackPolylineRef = useRef<GmpPolylineInstance | null>(null);

  // Recenter smoothly when mountain changes
  useEffect(() => {
    if (!map) return;
    map.panTo(mountainCenter);
    map.setZoom(13);
  }, [map, mountainCenter.lat, mountainCenter.lng]);

  // Follow live hiker position smoothly when followGps is enabled
  useEffect(() => {
    if (!map || !followGps || !hikerCoords) return;
    map.panTo(hikerCoords);
  }, [map, followGps, hikerCoords?.lat, hikerCoords?.lng]);

  // Render main hiking trail polyline imperatively in useRef
  useEffect(() => {
    const gmp = getGoogleMaps();
    if (!map || !gmp?.maps?.Polyline) return;

    if (routePolylineRef.current) {
      routePolylineRef.current.setMap(null);
    }

    routePolylineRef.current = new gmp.maps.Polyline({
      path: posts.map((p) => p.coordinates),
      geodesic: true,
      strokeColor: '#10B981',
      strokeOpacity: 0.92,
      strokeWeight: 4,
      map,
    });

    return () => {
      if (routePolylineRef.current) {
        routePolylineRef.current.setMap(null);
        routePolylineRef.current = null;
      }
    };
  }, [map, posts]);

  // Render live GPS recorded track polyline imperatively in useRef
  useEffect(() => {
    const gmp = getGoogleMaps();
    if (!map || !gmp?.maps?.Polyline) return;

    if (trackPolylineRef.current) {
      trackPolylineRef.current.setMap(null);
      trackPolylineRef.current = null;
    }

    if (recordedPoints.length > 1) {
      trackPolylineRef.current = new gmp.maps.Polyline({
        path: recordedPoints.map((pt) => ({ lat: pt.lat, lng: pt.lng })),
        geodesic: true,
        strokeColor: '#38BDF8',
        strokeOpacity: 1,
        strokeWeight: 4.5,
        map,
      });
    }

    return () => {
      if (trackPolylineRef.current) {
        trackPolylineRef.current.setMap(null);
        trackPolylineRef.current = null;
      }
    };
  }, [map, recordedPoints]);

  return null;
};

const PostMarkerItem: React.FC<{
  post: HikingPost;
  index: number;
  isSelected: boolean;
  onSelect: (post: HikingPost) => void;
  onClose: () => void;
}> = ({ post, index, isSelected, onSelect, onClose }) => {
  const [markerRef, marker] = useAdvancedMarkerRef();

  const bgClass = post.isSummit
    ? 'bg-amber-400 text-slate-950 border-amber-200'
    : post.isCampRecommended
    ? 'bg-emerald-500 text-slate-950 border-emerald-200'
    : index === 0
    ? 'bg-blue-500 text-white border-blue-200'
    : 'bg-slate-900 text-white border-slate-300';

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={post.coordinates}
        title={`${post.name} (${post.elevationM} mdpl)`}
        onClick={() => onSelect(post)}
        zIndex={isSelected ? 40 : post.isSummit ? 30 : 20}
      >
        <div
          className={`flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-semibold shadow-md transition-transform ${bgClass} ${
            isSelected ? 'scale-110 ring-2 ring-amber-400' : ''
          }`}
        >
          <span className="font-mono">{post.isSummit ? '▲' : index}</span>
          <span className="max-w-[110px] truncate">{post.name.split(' ')[0]}</span>
        </div>
      </AdvancedMarker>

      {isSelected && marker && (
        <InfoWindow anchor={marker} onCloseClick={onClose} maxWidth={250}>
          <div className="p-1 text-slate-900">
            <p className="font-semibold text-sm leading-snug">{post.name}</p>
            <p className="text-xs font-mono text-slate-600 mt-0.5 tabular-nums">
              {post.elevationM.toLocaleString('id-ID')} mdpl · {post.cumulativeKm} km
            </p>
            <p className="text-xs text-slate-700 mt-1.5 leading-relaxed">{post.terrainNote}</p>
            {post.facilities.length > 0 && (
              <p className="text-[11px] text-emerald-700 font-medium mt-1.5">
                Fasilitas: {post.facilities.join(' · ')}
              </p>
            )}
          </div>
        </InfoWindow>
      )}
    </>
  );
};

export const LiveTrailMap: React.FC<LiveTrailMapProps> = ({
  mountain,
  selectedPost,
  onSelectPost,
  hikerCoords,
  recordedPoints,
  mapEngine,
  isOfflineMode,
  isDark,
  isTracking,
  trailPosition,
  hikerHeadingDeg,
  compact = false,
}) => {
  const apiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) || '';
  const [mapsUnavailable, setMapsUnavailable] = useState(false);
  const [followGps, setFollowGps] = useState(false);

  useEffect(() => {
    if (isTracking) {
      setFollowGps(true);
    }
  }, [isTracking]);

  useEffect(() => {
    const onQuota = () => setMapsUnavailable(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  const shouldRenderOfflineTopo =
    isOfflineMode || mapEngine === 'offline-topo' || !apiKey || mapsUnavailable;

  if (shouldRenderOfflineTopo) {
    return (
      <OfflineTopoMap
        mountain={mountain}
        selectedPostId={selectedPost?.id ?? null}
        onSelectPost={(post) => onSelectPost(post)}
        hikerCoords={hikerCoords}
        recordedPoints={recordedPoints}
        isDark={isDark}
        isTracking={isTracking}
        trailPosition={trailPosition}
        hikerHeadingDeg={hikerHeadingDeg}
        compact={compact}
      />
    );
  }

  return (
    <div
      data-testid="google-live-map"
      className={`relative w-full ${
        compact ? 'h-[310px] sm:h-[340px]' : 'h-[360px] sm:h-[460px] lg:h-[560px]'
      } rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800`}
    >
      <APIProvider apiKey={apiKey} language="id" region="ID" libraries={['marker']}>
        <GoogleMap
          style={{ width: '100%', height: '100%' }}
          mapId="DEMO_MAP_ID"
          defaultCenter={mountain.center}
          defaultZoom={13}
          mapTypeId={mapEngine === 'google-satellite' ? 'hybrid' : 'terrain'}
          gestureHandling="greedy"
          disableDefaultUI={false}
          streetViewControl={false}
          mapTypeControl={false}
          colorScheme={isDark ? 'DARK' : 'LIGHT'}
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          onDragstart={() => setFollowGps(false)}
        >
          <TrailPolylines
            posts={mountain.posts}
            recordedPoints={recordedPoints}
            mountainCenter={mountain.center}
            hikerCoords={hikerCoords}
            followGps={followGps}
          />

          {mountain.posts.map((post, idx) => (
            <PostMarkerItem
              key={post.id}
              post={post}
              index={idx}
              isSelected={selectedPost?.id === post.id}
              onSelect={(p) => onSelectPost(p)}
              onClose={() => onSelectPost(null)}
            />
          ))}

          {hikerCoords && (
            <AdvancedMarker position={hikerCoords} title="Posisi Pendaki Saat Ini" zIndex={50}>
              <div className="relative flex items-center justify-center">
                <span className="w-7 h-7 rounded-full bg-sky-400/30 border border-sky-300/60" />
                <span className="absolute w-3.5 h-3.5 rounded-full bg-sky-500 border-2 border-white shadow" />
              </div>
            </AdvancedMarker>
          )}
        </GoogleMap>
      </APIProvider>

      {hikerCoords && (
        <button
          type="button"
          onClick={() => setFollowGps((v) => !v)}
          aria-label="Ikuti posisi GPS di peta online"
          title={followGps ? 'Auto-ikuti GPS aktif' : 'Pusatkan ke posisi saya'}
          className={`absolute top-3 left-3 min-h-[38px] px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 shadow-md transition-colors ${
            followGps
              ? 'bg-sky-500 text-white border-sky-400'
              : 'bg-white/95 dark:bg-[#0B0F14]/95 text-slate-800 dark:text-slate-100 border-slate-200 dark:border-slate-700'
          }`}
        >
          <LocateFixed className="w-3.5 h-3.5" />
          {followGps ? 'Mengikuti GPS' : 'Posisi Saya'}
        </button>
      )}
    </div>
  );
};
