import { useEffect, useRef, useState } from 'react';
import { MapContainer, useMap } from 'react-leaflet';
import L from 'leaflet';
import proj4 from 'proj4';
import '@geoman-io/leaflet-geoman-free';
import MapPanel from './MapPanel';
import 'leaflet/dist/leaflet.css';

delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
    iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon-2x.png',
    iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon.png',
    shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png',
});

// SIRGAS 2000 / UTM zone 22S (EPSG:31982) — cobre Curitiba/PR
proj4.defs(
    'EPSG:31982',
    '+proj=utm +zone=22 +south +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs'
);

// Reprojecta recursivamente coordenadas de EPSG:31982 → WGS84
const reprojectCoords = (coords: any): any => {
    if (typeof coords[0] === 'number') {
        const [lon, lat] = proj4('EPSG:31982', 'EPSG:4326', [coords[0], coords[1]]);
        return coords.length > 2 ? [lon, lat, coords[2]] : [lon, lat];
    }
    return (coords as any[]).map(reprojectCoords);
};

const reprojectGeoJSON = (geojson: any): any => {
    const clone = JSON.parse(JSON.stringify(geojson));
    if (Array.isArray(clone.features)) {
        clone.features.forEach((feature: any) => {
            if (feature.geometry?.coordinates) {
                feature.geometry.coordinates = reprojectCoords(feature.geometry.coordinates);
            }
        });
    }
    return clone;
};

export interface LayerConfig {
    id: string;
    label: string;
    file: string;
    color: string;
    geometryType?: 'polygon' | 'line' | 'point';
    type?: 'geojson' | 'raster' | 'tiles';
    url?: string;
    opacity?: number;
    tileUrl?: string;
    minZoom?: number;
    maxZoom?: number;
}

// Detecta se o GeoJSON precisa ser reprojetado de EPSG:31982 → WGS84
const detectNeedsReproject = (geojson: any): boolean => {
    const name: string = geojson?.crs?.properties?.name ?? '';
    if (name.includes('CRS84') || name.includes('4326')) return false;
    if (name.includes('31982')) return true;
    return false; // assume WGS84
};

const BASE_LAYER_CONFIGS: Record<string, { url: string; attribution: string; minZoom: number; maxZoom: number }> = {
    osm: { url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', attribution: '© OpenStreetMap contributors', minZoom: 1, maxZoom: 19 },
    satellite: { url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', attribution: '© Esri, Maxar, Earthstar Geographics', minZoom: 0, maxZoom: 19 },
    topo: { url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}', attribution: '© Esri, USGS, NOAA', minZoom: 1, maxZoom: 19 },
    streets: { url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', attribution: '© Esri, HERE, Garmin, FAO, NOAA, USGS', minZoom: 1, maxZoom: 19 },
    dark: { url: 'https://basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png', attribution: '© CartoDB © OpenStreetMap contributors', minZoom: 0, maxZoom: 19 },
    light: { url: 'https://basemaps.cartocdn.com/light_all/{z}/{x}/{y}.png', attribution: '© CartoDB © OpenStreetMap contributors', minZoom: 0, maxZoom: 19 },
    terrain: { url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Terrain_Base/MapServer/tile/{z}/{y}/{x}', attribution: '© Esri, USGS, NOAA', minZoom: 3, maxZoom: 19 },
    natgeo: { url: 'https://server.arcgisonline.com/ArcGIS/rest/services/NatGeo_World_Map/MapServer/tile/{z}/{y}/{x}', attribution: '© National Geographic, Esri', minZoom: 3, maxZoom: 19 },
};

// Controller para trocar mapa base
const BaseLayerController = ({ baseLayer }: { baseLayer: string }) => {
    const map = useMap();
    const tileLayerRef = useRef<L.TileLayer | null>(null);

    useEffect(() => {
        // Remove apenas a camada que controlamos (sem iterar durante remoção)
        if (tileLayerRef.current) {
            map.removeLayer(tileLayerRef.current);
            tileLayerRef.current = null;
        }

        const cfg = BASE_LAYER_CONFIGS[baseLayer];
        if (cfg) {
            map.setMinZoom(cfg.minZoom);
            // sem attribution: gerenciado manualmente via div externo
            // maxNativeZoom: tile server só tem até cfg.maxZoom, mas o mapa pode ir além (upscale)
            tileLayerRef.current = L.tileLayer(cfg.url, { minZoom: cfg.minZoom, maxNativeZoom: cfg.maxZoom, maxZoom: 23, zIndex: 1 }).addTo(map);
            tileLayerRef.current.bringToBack();
            const z = map.getZoom();
            if (z < cfg.minZoom) map.setZoom(cfg.minZoom);
        }
    }, [baseLayer, map]);

    return null;
};

// Camada GeoJSON carregada de /Produtos/<file>, reprojetada de SIRGAS2000 UTM para WGS84
const GeoJSONLayer = ({ layer, visible }: { layer: LayerConfig; visible: boolean }) => {
    const map = useMap();
    const leafletLayer = useRef<L.GeoJSON | null>(null);
    const visibleRef = useRef(visible);

    useEffect(() => {
        visibleRef.current = visible;
    }, [visible]);

    // Carrega o arquivo apenas uma vez
    useEffect(() => {
        let cancelled = false;

        fetch(`${import.meta.env.BASE_URL}Produtos/${encodeURIComponent(layer.file)}`)
            .then(r => { if (!r.ok) throw new Error('not found'); return r.json(); })
            .then(data => {
                if (cancelled) return;
                const reprojected = detectNeedsReproject(data) ? reprojectGeoJSON(data) : data;
                const geoLayer = L.geoJSON(reprojected, {
                    style: { color: layer.color, weight: 2, fillOpacity: 0.3, fillColor: layer.color },
                    onEachFeature: (feature, l) => {
                        if (!feature.properties) return;
                        const entries = Object.entries(feature.properties).filter(
                            ([, v]) => v !== null && v !== undefined && v !== '' && String(v).toLowerCase() !== 'null'
                        );
                        if (entries.length === 0) return;
                        // Mapa de sufixo de unidade por nome de campo (case-insensitive)
                        const UNITS: Record<string, string> = {
                            area: ' m²',
                            comprimento: ' m',
                            length: ' m',
                            perimetro: ' m',
                            perimeter: ' m',
                            extensao: ' m',
                            altura: ' m',
                            height: ' m',
                            largura: ' m',
                            width: ' m',
                        };
                        const getUnit = (key: string) => UNITS[key.toLowerCase()] ?? '';
                        const rows = entries.map(([k, v]) =>
                            `<tr>
                                <td style="padding:4px 10px 4px 0;color:#6b7280;font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:.04em;white-space:nowrap;vertical-align:top">${k}</td>
                                <td style="padding:4px 0;color:#111827;font-size:12px;line-height:1.4">${v}${getUnit(k)}</td>
                            </tr>`
                        ).join('');
                        const html =
                            `<div style="min-width:180px;max-width:280px;font-family:system-ui,-apple-system,sans-serif">
                                <div style="height:4px;border-radius:2px 2px 0 0;margin:-8px -14px 10px;background:${layer.color}"></div>
                                <div style="font-size:13px;font-weight:700;color:#111827;margin-bottom:8px;padding-bottom:6px;border-bottom:1px solid #f0f0f0">${layer.label}</div>
                                <table style="border-collapse:collapse;width:100%">${rows}</table>
                            </div>`;
                        l.bindPopup(html, { maxWidth: 300 });
                    },
                });
                leafletLayer.current = geoLayer;
                if (visibleRef.current) geoLayer.addTo(map);
            })
            .catch(() => { /* arquivo ainda não existe */ });

        return () => {
            cancelled = true;
            if (leafletLayer.current) map.removeLayer(leafletLayer.current);
        };
    }, [layer.file, layer.color, map]);

    // Controla visibilidade sem recarregar
    useEffect(() => {
        if (!leafletLayer.current) return;
        if (visible) leafletLayer.current.addTo(map);
        else map.removeLayer(leafletLayer.current);
    }, [visible, map]);

    return null;
};

interface MapProps {
    baseLayer: string;
    layers: LayerConfig[];
    layerVisibility: Record<string, boolean>;
    legendVisible?: boolean;
    downloadVisible?: boolean;
    attrVisible?: boolean;
}

// ─── Scale bar ────────────────────────────────────────────────────────────────
const ScaleControl = () => {
    const map = useMap();
    useEffect(() => {
        const ctrl = L.control.scale({ imperial: false, position: 'bottomleft' });
        ctrl.addTo(map);
        return () => { ctrl.remove(); };
    }, [map]);
    return null;
};

// ─── Geoman draw/select toolbar ───────────────────────────────────────────────
const GeomanControls = () => {
    const map = useMap();
    useEffect(() => {
        if (!(map as any).pm) return;
        (map as any).pm.addControls({
            position: 'topleft',
            drawMarker: true,
            drawPolyline: true,
            drawPolygon: true,
            drawCircle: true,
            drawRectangle: true,
            editMode: true,
            dragMode: true,
            cutPolygon: false,
            removalMode: true,
            rotateMode: false,
        });
        (map as any).pm.setLang('pt_br');
        return () => { (map as any).pm.removeControls(); };
    }, [map]);
    return null;
};

// ─── Coordenadas do cursor (native L.control) ────────────────────────────────
const CoordsDisplay = () => {
    const map = useMap();
    useEffect(() => {
        const ctrl = new L.Control({ position: 'bottomright' });
        let container: HTMLDivElement;
        ctrl.onAdd = () => {
            container = L.DomUtil.create('div', '') as HTMLDivElement;
            container.style.cssText = [
                'background:rgba(255,255,255,0.82)',
                'backdrop-filter:blur(20px) saturate(180%)',
                '-webkit-backdrop-filter:blur(20px) saturate(180%)',
                'border:1px solid rgba(0,0,0,0.08)',
                'border-radius:14px',
                'padding:10px 14px',
                'box-shadow:0 4px 24px rgba(0,0,0,0.12),0 1px 4px rgba(0,0,0,0.08)',
                'pointer-events:none',
                'margin-bottom:30px',
                'min-width:220px',
            ].join(';');
            container.innerHTML = `
                <div style="font-size:10px;font-weight:600;letter-spacing:0.08em;color:#8e8e93;font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text',sans-serif;text-transform:uppercase;margin-bottom:8px">Posição do cursor</div>
                <div style="display:grid;grid-template-columns:28px 1fr 1fr;row-gap:5px;align-items:baseline">
                  <span style="font-size:10px;font-weight:600;color:#8e8e93;font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text',sans-serif">UTM</span>
                  <span id="coords-utm-1" style="font-size:12px;font-weight:500;color:#1c1c1e;font-family:'SF Mono','Fira Mono',monospace;letter-spacing:0.02em">—</span>
                  <span id="coords-utm-2" style="font-size:12px;font-weight:500;color:#1c1c1e;font-family:'SF Mono','Fira Mono',monospace;letter-spacing:0.02em;padding-left:6px">—</span>
                  <span style="font-size:10px;font-weight:600;color:#8e8e93;font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text',sans-serif">Geo</span>
                  <span id="coords-geo-1" style="font-size:12px;font-weight:500;color:#1c1c1e;font-family:'SF Mono','Fira Mono',monospace;letter-spacing:0.02em">—</span>
                  <span id="coords-geo-2" style="font-size:12px;font-weight:500;color:#1c1c1e;font-family:'SF Mono','Fira Mono',monospace;letter-spacing:0.02em;padding-left:6px">—</span>
                </div>`;
            return container;
        };
        ctrl.addTo(map);
        const onMove = (e: L.LeafletMouseEvent) => {
            const { lat, lng } = e.latlng;
            const [easting, northing] = proj4('EPSG:4326', 'EPSG:31982', [lng, lat]);
            const utm1 = container.querySelector('#coords-utm-1') as HTMLElement;
            const utm2 = container.querySelector('#coords-utm-2') as HTMLElement;
            const geo1 = container.querySelector('#coords-geo-1') as HTMLElement;
            const geo2 = container.querySelector('#coords-geo-2') as HTMLElement;
            if (utm1) utm1.textContent = `E ${easting.toFixed(1)}m`;
            if (utm2) utm2.textContent = `N ${northing.toFixed(1)}m`;
            if (geo1) geo1.textContent = `${lat >= 0 ? 'N' : 'S'} ${Math.abs(lat).toFixed(6)}°`;
            if (geo2) geo2.textContent = `${lng >= 0 ? 'L' : 'O'} ${Math.abs(lng).toFixed(6)}°`;
        };
        const onOut = () => {
            const utm1 = container.querySelector('#coords-utm-1') as HTMLElement;
            const utm2 = container.querySelector('#coords-utm-2') as HTMLElement;
            const geo1 = container.querySelector('#coords-geo-1') as HTMLElement;
            const geo2 = container.querySelector('#coords-geo-2') as HTMLElement;
            if (utm1) utm1.textContent = '—';
            if (utm2) utm2.textContent = '—';
            if (geo1) geo1.textContent = '—';
            if (geo2) geo2.textContent = '—';
        };
        map.on('mousemove', onMove);
        map.on('mouseout', onOut);
        return () => {
            map.off('mousemove', onMove);
            map.off('mouseout', onOut);
            ctrl.remove();
        };
    }, [map]);
    return null;
};

// ─── Rosa dos ventos ──────────────────────────────────────────────────────────
const NorthArrow = () => {
    const map = useMap();
    useEffect(() => {
        const ctrl = new L.Control({ position: 'topleft' });
        ctrl.onAdd = () => {
            const div = L.DomUtil.create('div', '') as HTMLDivElement;
            div.style.cssText = 'background:rgba(255,255,255,0.85);backdrop-filter:blur(8px);border:1px solid rgba(0,0,0,0.1);border-radius:50%;width:40px;height:40px;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 8px rgba(0,0,0,0.15);pointer-events:none;';
            div.innerHTML = `<svg viewBox="0 0 40 40" width="28" height="28" style="display:inline;">
  <polygon points="20,5 23,19 20,17 17,19" fill="#1a1a1a"/>
  <polygon points="20,35 23,21 20,23 17,21" fill="#9ca3af"/>
  <text x="20" y="14" text-anchor="middle" font-size="8" font-weight="700" fill="#1a1a1a" font-family="system-ui,sans-serif">N</text>
</svg>`;
            return div;
        };
        ctrl.addTo(map);
        return () => { ctrl.remove(); };
    }, [map]);
    return null;
};

const Map = ({ baseLayer, layers, layerVisibility, legendVisible = true, downloadVisible = false, attrVisible = false }: MapProps) => {
    const attribution = BASE_LAYER_CONFIGS[baseLayer]?.attribution ?? '';
    const [rasterLoading, setRasterLoading] = useState<string | null>(null);
    const isError = rasterLoading?.startsWith('❌');
    return (
        <div className="relative h-full w-full">
            <MapContainer
                center={[-25.456668, -49.227255]}
                zoom={19}
                maxZoom={23}
                style={{ height: '100%', width: '100%' }}
                className="z-0"
                zoomControl={false}
                attributionControl={false}
            >
                <BaseLayerController baseLayer={baseLayer} />
                {layers.map(layer => (
                    layer.type === 'tiles'
                        ? <TileLayerComp key={layer.id} layer={layer} visible={layerVisibility[layer.id] ?? true} />
                        : layer.type === 'raster'
                            ? <GeoTIFFLayer key={layer.id} layer={layer} visible={layerVisibility[layer.id] ?? true} onLoadingChange={setRasterLoading} />
                            : <GeoJSONLayer key={layer.id} layer={layer} visible={layerVisibility[layer.id] ?? true} />
                ))}
                <ScaleControl />
                <GeomanControls />
                <CoordsDisplay />
                <ZoomControl />
                <NorthArrow />
            </MapContainer>
            {rasterLoading && (
                <div
                    onClick={isError ? () => setRasterLoading(null) : undefined}
                    style={{
                        position: 'absolute', top: '50%', left: '50%',
                        transform: 'translate(-50%, -50%)',
                        zIndex: 1000,
                        pointerEvents: isError ? 'auto' : 'none',
                        cursor: isError ? 'pointer' : 'default',
                        background: isError ? 'rgba(180,0,0,0.82)' : 'rgba(0,0,0,0.70)',
                        backdropFilter: 'blur(8px)',
                        color: '#fff', borderRadius: '14px',
                        padding: '14px 24px', fontSize: '13px',
                        fontFamily: 'system-ui, sans-serif',
                        boxShadow: '0 4px 24px rgba(0,0,0,0.3)',
                        maxWidth: '320px', textAlign: 'center', lineHeight: '1.5',
                    }}>
                    {rasterLoading}
                    {isError && <div style={{ fontSize: '11px', marginTop: '6px', opacity: 0.8 }}>Clique para fechar</div>}
                </div>
            )}
            {(legendVisible || downloadVisible || attrVisible) && <MapPanel layers={layers} layerVisibility={layerVisibility} legendVisible={!!legendVisible} downloadVisible={!!downloadVisible} attrVisible={!!attrVisible} />}
            {/* Atribuição manual — muda com o basemap */}
            <div
                style={{
                    position: 'absolute', bottom: 0, right: 0, zIndex: 1000,
                    background: 'rgba(255,255,255,0.75)', backdropFilter: 'blur(4px)',
                    fontSize: '11px', color: '#444', padding: '2px 6px',
                    borderTopLeftRadius: '4px', pointerEvents: 'none',
                }}
                dangerouslySetInnerHTML={{ __html: attribution }}
            />
        </div>
    );
};

// ─── Camada de tiles XYZ locais ──────────────────────────────────
const TileLayerComp = ({ layer, visible }: { layer: LayerConfig; visible: boolean }) => {
    const map = useMap();
    const tileLayerRef = useRef<L.TileLayer | null>(null);

    useEffect(() => {
        if (!layer.tileUrl) return;
        const tl = L.tileLayer(layer.tileUrl, {
            opacity: layer.opacity ?? 0.85,
            minZoom: layer.minZoom ?? 16,
            maxZoom: layer.maxZoom ?? 21,
            tileSize: 256,
            zIndex: 2,
        });
        tileLayerRef.current = tl;
        if (visible) tl.addTo(map);
        return () => { tl.remove(); };
    }, [layer.tileUrl, layer.opacity, layer.minZoom, layer.maxZoom, map]);

    useEffect(() => {
        if (!tileLayerRef.current) return;
        if (visible) tileLayerRef.current.addTo(map);
        else tileLayerRef.current.remove();
    }, [visible, map]);

    return null;
};

// ─── Camada raster GeoTIFF carregada de URL externa ─────────────────────────
const GeoTIFFLayer = ({
    layer, visible, onLoadingChange,
}: {
    layer: LayerConfig;
    visible: boolean;
    onLoadingChange?: (msg: string | null) => void;
}) => {
    const map = useMap();
    const leafletLayerRef = useRef<any>(null);
    const visibleRef = useRef(visible);

    useEffect(() => {
        visibleRef.current = visible;
    }, [visible]);

    useEffect(() => {
        if (!layer.url && !layer.file) return;
        let cancelled = false;

        const load = async () => {
            try {
                onLoadingChange?.('⏳ Baixando ortofoto… 0%');
                const [parseGeoraster, { default: GeoRasterLayer }] = await Promise.all([
                    import('georaster').then(m => m.default ?? m),
                    import('georaster-layer-for-leaflet'),
                ]);
                const src = (layer.file
                    ? `${import.meta.env.BASE_URL}Produtos/${encodeURIComponent(layer.file)}`
                    : null) ?? layer.url!;
                // tenta local; se falhar usa URL externa
                let response = await fetch(src);
                if (!response.ok && layer.url && src !== layer.url) {
                    response = await fetch(layer.url);
                }
                if (!response.ok) throw new Error(`HTTP ${response.status} — verifique se o arquivo é público`);
                if (cancelled) return;

                // download com progresso
                const contentLength = Number(response.headers.get('content-length') ?? 0);
                const reader = response.body!.getReader();
                const chunks: Uint8Array[] = [];
                let received = 0;
                while (true) {
                    const { done, value } = await reader.read();
                    if (done) break;
                    if (cancelled) return;
                    chunks.push(value);
                    received += value.length;
                    if (contentLength > 0) {
                        const pct = Math.round((received / contentLength) * 100);
                        onLoadingChange?.(`⏳ Baixando ortofoto… ${pct}%`);
                    }
                }
                const buffer = new Uint8Array(received);
                let offset = 0;
                for (const chunk of chunks) { buffer.set(chunk, offset); offset += chunk.length; }

                if (cancelled) return;
                onLoadingChange?.('⏳ Processando ortofoto…');
                const georaster = await parseGeoraster(buffer.buffer);
                if (cancelled) return;
                const rasterLayer = new GeoRasterLayer({
                    georaster,
                    proj4,
                    opacity: layer.opacity ?? 0.8,
                    resolution: 256,
                });
                leafletLayerRef.current = rasterLayer;
                if (visibleRef.current) rasterLayer.addTo(map);
                onLoadingChange?.(null);
            } catch (e) {
                const msg = e instanceof Error ? e.message : String(e);
                console.error(`[GeoTIFFLayer] Erro:`, e);
                onLoadingChange?.(`❌ Erro ao carregar ortofoto:\n${msg}`);
            }
        };

        load();
        return () => {
            cancelled = true;
            onLoadingChange?.(null);
            if (leafletLayerRef.current) map.removeLayer(leafletLayerRef.current);
        };
    }, [layer.url, layer.file, layer.opacity, layer.id, map, onLoadingChange]);

    useEffect(() => {
        if (!leafletLayerRef.current) return;
        if (visible) leafletLayerRef.current.addTo(map);
        else map.removeLayer(leafletLayerRef.current);
    }, [visible, map]);

    return null;
};

// zoom control posicionado top-right fora do stack padrão
const ZoomControl = () => {
    const map = useMap();
    useEffect(() => {
        const ctrl = L.control.zoom({ position: 'topleft' });
        ctrl.addTo(map);
        return () => { ctrl.remove(); };
    }, [map]);
    return null;
};

export default Map;