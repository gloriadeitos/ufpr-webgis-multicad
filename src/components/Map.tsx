import { useCallback, useEffect, useRef, useState } from 'react';
import 'ol/ol.css';
import OLMap from 'ol/Map';
import View from 'ol/View';
import TileLayer from 'ol/layer/Tile';
import WebGLTileLayer from 'ol/layer/WebGLTile';
import VectorLayer from 'ol/layer/Vector';
import VectorSource from 'ol/source/Vector';
import XYZ from 'ol/source/XYZ';
import TileArcGISRest from 'ol/source/TileArcGISRest';
import GeoTIFFSource from 'ol/source/GeoTIFF';
import { fromLonLat, transform } from 'ol/proj';
import { GeoJSON } from 'ol/format';
import { Style, Stroke, Fill, Circle as CircleStyle } from 'ol/style';
import { defaults as defaultControls } from 'ol/control';
import Overlay from 'ol/Overlay';
import { getRenderPixel } from 'ol/render';
import proj4 from 'proj4';
import { register } from 'ol/proj/proj4';
import MapPanel from './MapPanel';
import { FontAwesomeIcon, faEye, faEyeSlash } from '../utils/Icons';
import MapPanelSheet from './MapPanelSheet';
import { useBreakpoint } from '../hooks/useBreakpoint';
import Draw from 'ol/interaction/Draw';
import Modify from 'ol/interaction/Modify';
import Snap from 'ol/interaction/Snap';
import Select from 'ol/interaction/Select';

// Configuração do SIRGAS 2000 / UTM zone 22S (EPSG:31982)
proj4.defs(
    'EPSG:31982',
    '+proj=utm +zone=22 +south +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs'
);
register(proj4);

// Constantes de projeção
const DEFAULT_PROJECTION = 'EPSG:3857';
const GEOGRAPHIC_PROJECTION = 'EPSG:4326';
const UTM_PROJECTION = 'EPSG:31982';

export interface LayerConfig {
    id: string;
    label: string;
    file: string;
    color: string;
    geometryType?: 'polygon' | 'line' | 'point';
    type?: 'geojson' | 'raster' | 'tiles';
    url?: string;
    opacity?: number;
    downloadOnly?: boolean;
    extraDownloads?: { label: string; file: string }[];
    tileUrl?: string;
    minZoom?: number;
    maxZoom?: number;
}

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

// Detecta se o GeoJSON precisa ser reprojetado
const detectNeedsReproject = (geojson: any): boolean => {
    const name: string = geojson?.crs?.properties?.name ?? '';
    if (name.includes('CRS84') || name.includes('4326')) return false;
    if (name.includes('31982')) return true;
    return false;
};



// Estilos para features — fill com 33% de opacidade (igual à legenda: color + '55')
const getFeatureStyle = (color: string, geometryType?: string): Style | Style[] => {
    if (geometryType === 'line') {
        return new Style({
            stroke: new Stroke({ color, width: 2 }),
        });
    } else if (geometryType === 'point') {
        return [
            new Style({
                image: new CircleStyle({
                    radius: 7,
                    fill: new Fill({ color: color + '55' }),
                    stroke: new Stroke({ color, width: 2 }),
                }),
            }),
            new Style({
                image: new CircleStyle({
                    radius: 2.5,
                    fill: new Fill({ color }),
                }),
            }),
        ];
    } else {
        return new Style({
            stroke: new Stroke({ color, width: 2 }),
            fill: new Fill({ color: color + '55' }),
        });
    }
};

// ─── Drawing engine ──────────────────────────────────────────────────────────
type DrawTool = 'cursor' | 'point' | 'line' | 'polygon' | 'circle';

class DrawingEngine {
    private vectorSource = new VectorSource();
    readonly vectorLayer: VectorLayer<VectorSource>;
    private drawInteraction: Draw | null = null;
    private modifyInteraction: Modify;
    private snapInteraction: Snap;
    private selectInteraction: Select;
    private keyHandler: ((e: KeyboardEvent) => void) | null = null;
    private map: OLMap;

    constructor(map: OLMap) {
        this.map = map;
        this.vectorLayer = new VectorLayer({
            source: this.vectorSource,
            zIndex: 50,
            style: (feature) => {
                const type = feature.getGeometry()?.getType();
                const color = '#007AFF';
                if (type === 'Point') return new Style({
                    image: new CircleStyle({ radius: 6, fill: new Fill({ color }), stroke: new Stroke({ color: '#fff', width: 2 }) }),
                });
                if (type === 'LineString') return new Style({ stroke: new Stroke({ color, width: 2.5 }) });
                return new Style({ stroke: new Stroke({ color, width: 2 }), fill: new Fill({ color: color + '33' }) });
            },
        });
        this.map.addLayer(this.vectorLayer);

        this.modifyInteraction = new Modify({ source: this.vectorSource });
        this.snapInteraction = new Snap({ source: this.vectorSource });
        this.selectInteraction = new Select({
            layers: (l) => l === this.vectorLayer,
            style: (feature) => {
                const type = feature.getGeometry()?.getType();
                const color = '#007AFF';
                if (type === 'Point') return [
                    new Style({ image: new CircleStyle({ radius: 10, fill: new Fill({ color: '#fff' }) }) }),
                    new Style({ image: new CircleStyle({ radius: 7, fill: new Fill({ color }), stroke: new Stroke({ color: '#fff', width: 2 }) }) }),
                ];
                if (type === 'LineString') return [
                    new Style({ stroke: new Stroke({ color: '#fff', width: 5 }) }),
                    new Style({ stroke: new Stroke({ color, width: 3 }) }),
                ];
                return [
                    new Style({ stroke: new Stroke({ color: '#fff', width: 4 }) }),
                    new Style({ stroke: new Stroke({ color, width: 2.5 }), fill: new Fill({ color: color + '55' }) }),
                ];
            },
        });
        this.map.addInteraction(this.modifyInteraction);
        this.map.addInteraction(this.snapInteraction);
        this.map.addInteraction(this.selectInteraction);

        this.keyHandler = (e: KeyboardEvent) => {
            if ((e.key === 'Delete' || e.key === 'Backspace') && document.activeElement === document.body) {
                this.deleteSelected();
            }
            if (e.key === 'Escape') this.setTool('cursor');
        };
        document.addEventListener('keydown', this.keyHandler);
    }

    setTool(tool: DrawTool) {
        if (this.drawInteraction) {
            this.map.removeInteraction(this.drawInteraction);
            this.drawInteraction = null;
        }
        if (tool !== 'cursor') {
            const typeMap: Record<DrawTool, string> = {
                cursor: '', point: 'Point', line: 'LineString', polygon: 'Polygon', circle: 'Circle',
            };
            this.drawInteraction = new Draw({ source: this.vectorSource, type: typeMap[tool] as any });
            this.map.addInteraction(this.drawInteraction);
        }
        this.map.getTargetElement().style.cursor = tool === 'cursor' ? '' : 'crosshair';
    }

    deleteSelected() {
        const features = this.selectInteraction.getFeatures();
        features.forEach(f => this.vectorSource.removeFeature(f));
        features.clear();
    }

    clearAll() {
        this.selectInteraction.getFeatures().clear();
        this.vectorSource.clear();
    }

    destroy() {
        if (this.drawInteraction) this.map.removeInteraction(this.drawInteraction);
        this.map.removeInteraction(this.modifyInteraction);
        this.map.removeInteraction(this.snapInteraction);
        this.map.removeInteraction(this.selectInteraction);
        this.map.removeLayer(this.vectorLayer);
        if (this.keyHandler) document.removeEventListener('keydown', this.keyHandler);
    }
}

// ─── Drawing Toolbar UI ───────────────────────────────────────────────────────
const _sfDraw = "-apple-system,BlinkMacSystemFont,'SF Pro Text',sans-serif";

const DrawingToolbar = ({ map, hidden }: { map: OLMap | null; hidden?: boolean }) => {
    const engineRef = useRef<DrawingEngine | null>(null);
    const [activeTool, setActiveTool] = useState<DrawTool>('cursor');
    const [hasFeatures, setHasFeatures] = useState(false);
    const [rotation, setRotation] = useState(0);
    const [isFullscreen, setIsFullscreen] = useState(false);

    useEffect(() => {
        if (!map) return;
        const engine = new DrawingEngine(map);
        engineRef.current = engine;

        const onFeaturesChange = () =>
            setHasFeatures(engine.vectorLayer.getSource()!.getFeatures().length > 0);
        engine.vectorLayer.getSource()!.on('addfeature', onFeaturesChange);
        engine.vectorLayer.getSource()!.on('removefeature', onFeaturesChange);
        engine.vectorLayer.getSource()!.on('clear', onFeaturesChange);

        const view = map.getView();
        const onRotChange = () => setRotation(view.getRotation());
        view.on('change:rotation', onRotChange);

        const onFsChange = () => setIsFullscreen(!!document.fullscreenElement);
        document.addEventListener('fullscreenchange', onFsChange);

        return () => {
            engine.destroy();
            engineRef.current = null;
            view.un('change:rotation', onRotChange);
            document.removeEventListener('fullscreenchange', onFsChange);
        };
    }, [map]);

    const handleTool = (tool: DrawTool) => { setActiveTool(tool); engineRef.current?.setTool(tool); };
    const handleDelete = () => engineRef.current?.deleteSelected();
    const handleClear = () => { engineRef.current?.clearAll(); setHasFeatures(false); };
    const handleZoomIn = () => { if (!map) return; const v = map.getView(); v.animate({ zoom: (v.getZoom() ?? 10) + 1, duration: 200 }); };
    const handleZoomOut = () => { if (!map) return; const v = map.getView(); v.animate({ zoom: (v.getZoom() ?? 10) - 1, duration: 200 }); };
    const handleHome = () => { if (!map) return; map.getView().animate({ center: fromLonLat([-49.227255, -25.456668]), zoom: 19, rotation: 0, duration: 500 }); };
    const handleResetNorth = () => { if (!map) return; map.getView().animate({ rotation: 0, duration: 300 }); };
    const handleMyLocation = () => {
        if (!map || !navigator.geolocation) return;
        navigator.geolocation.getCurrentPosition((pos) => {
            map.getView().animate({ center: fromLonLat([pos.coords.longitude, pos.coords.latitude]), zoom: 17, duration: 500 });
        });
    };
    const handleFullscreen = () => {
        const el = (map?.getTargetElement()?.closest('.relative') as Element | null) ?? document.documentElement;
        if (!document.fullscreenElement) el.requestFullscreen?.();
        else document.exitFullscreen?.();
    };

    const glass: React.CSSProperties = {
        background: 'rgba(255,255,255,0.82)',
        backdropFilter: 'blur(24px) saturate(180%)',
        WebkitBackdropFilter: 'blur(24px) saturate(180%)',
        border: '1px solid rgba(255,255,255,0.6)',
        borderRadius: '16px',
        boxShadow: '0 4px 24px rgba(0,0,0,0.13),0 1px 4px rgba(0,0,0,0.07)',
        display: 'flex',
        flexDirection: 'column',
    };

    const btn = (opts: { active?: boolean; color?: string; br: string; disabled?: boolean }): React.CSSProperties => ({
        width: '36px', height: '36px', border: 'none', padding: 0,
        background: opts.active ? 'rgba(0,122,255,0.12)' : 'transparent',
        color: opts.active ? '#007AFF' : (opts.color ?? '#3c3c43'),
        cursor: opts.disabled ? 'default' : 'pointer',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        transition: 'background 0.15s, color 0.15s',
        fontFamily: _sfDraw,
        borderRadius: opts.br,
        opacity: opts.disabled ? 0.45 : 1,
        flexShrink: 0,
    });

    const T = '14px 14px 4px 4px';
    const M = '4px';
    const B = '4px 4px 14px 14px';

    const TOOLS: { id: DrawTool; label: string; icon: React.ReactNode }[] = [
        {
            id: 'cursor', label: 'Selecionar', icon: (
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                    <path d="M3 1.5l10 5.5-4.5 1L6 13.5 3 1.5z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" fill="none" />
                </svg>
            )
        },
        {
            id: 'point', label: 'Ponto', icon: (
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                    <circle cx="8" cy="7" r="3" stroke="currentColor" strokeWidth="1.5" />
                    <line x1="8" y1="10" x2="8" y2="14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                </svg>
            )
        },
        {
            id: 'line', label: 'Linha', icon: (
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                    <polyline points="2,13 6,7 10,10 14,3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
            )
        },
        {
            id: 'polygon', label: 'Polígono', icon: (
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                    <polygon points="8,2 14,6 12,13 4,13 2,6" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinejoin="round" />
                </svg>
            )
        },
        {
            id: 'circle', label: 'Círculo', icon: (
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                    <circle cx="8" cy="8" r="5.5" stroke="currentColor" strokeWidth="1.5" />
                </svg>
            )
        },
    ];

    return (
        <div style={{ position: 'absolute', left: '10px', top: '10px', zIndex: 1000, display: 'flex', flexDirection: 'column', gap: '6px', pointerEvents: hidden ? 'none' : 'auto', opacity: hidden ? 0 : 1, transition: 'opacity 0.2s ease', visibility: hidden ? 'hidden' : 'visible' }}>

            {/* ── Controles do mapa ── */}
            <div style={glass}>
                <button title="Ampliar" onClick={handleZoomIn} style={btn({ br: T })}>
                    <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><line x1="8" y1="3" x2="8" y2="13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /><line x1="3" y1="8" x2="13" y2="8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
                </button>
                <button title="Reduzir" onClick={handleZoomOut} style={btn({ br: M })}>
                    <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><line x1="3" y1="8" x2="13" y2="8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
                </button>
                <button title="Vista inicial" onClick={handleHome} style={btn({ br: M })}>
                    <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M2 8L8 2l6 6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" fill="none" /><path d="M4 6v6a1 1 0 001 1h2v-3h2v3h2a1 1 0 001-1V6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" fill="none" /></svg>
                </button>
                <button title="Minha localização" onClick={handleMyLocation} style={btn({ br: M })}>
                    <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><circle cx="8" cy="8" r="3" stroke="currentColor" strokeWidth="1.5" /><line x1="8" y1="1" x2="8" y2="3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /><line x1="8" y1="12.5" x2="8" y2="15" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /><line x1="1" y1="8" x2="3.5" y2="8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /><line x1="12.5" y1="8" x2="15" y2="8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
                </button>
                <button title={isFullscreen ? 'Sair da tela cheia' : 'Tela cheia'} onClick={handleFullscreen} style={btn({ br: M })}>
                    {isFullscreen
                        ? <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M6 2H2v4M10 2h4v4M6 14H2v-4M10 14h4v-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
                        : <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
                    }
                </button>
                <button
                    title={rotation !== 0 ? 'Alinhar ao norte' : 'Norte'}
                    onClick={handleResetNorth}
                    style={btn({ br: B })}
                >
                    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" style={{ transform: `rotate(${-rotation}rad)`, transition: 'transform 0.2s' }}>
                        <path d="M10 2 L12 10 L10 8.5 L8 10 Z" fill="currentColor" />
                        <path d="M10 18 L12 10 L10 11.5 L8 10 Z" fill="currentColor" opacity="0.35" />
                    </svg>
                </button>
            </div>

            {/* ── Ferramentas de desenho ── */}
            <div style={glass}>
                {TOOLS.map((tool, i) => (
                    <button
                        key={tool.id}
                        title={tool.label}
                        onClick={() => handleTool(tool.id)}
                        style={btn({ active: activeTool === tool.id, br: i === 0 ? T : i === TOOLS.length - 1 ? B : M })}
                    >
                        {tool.icon}
                    </button>
                ))}
            </div>

            {/* ── Ações ── */}
            <div style={glass}>
                <button title="Deletar selecionado" onClick={handleDelete} style={btn({ color: '#FF3B30', br: T })}>
                    <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M3 5h10M6 5V3.5a.5.5 0 01.5-.5h3a.5.5 0 01.5.5V5M6.5 8v4M9.5 8v4M4 5l.7 7.1A1 1 0 005.7 13h4.6a1 1 0 001-.9L12 5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
                </button>
                <button title="Limpar tudo" onClick={() => { if (hasFeatures) handleClear(); }} style={btn({ br: B, disabled: !hasFeatures })}>
                    <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M2 13h12M3.5 13l2-5.5L8 9l2.5-7 2 5.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
                </button>
            </div>
        </div>
    );
};


// ─── Componentes do mapa ──────────────────────────────────────────────────────

// Controller para trocar mapa base
const BaseLayerController = ({ baseLayer, map }: { baseLayer: string; map: OLMap | null }) => {
    const baseLayerRef = useRef<TileLayer<XYZ> | null>(null);

    useEffect(() => {
        if (!map) return;

        if (baseLayerRef.current) {
            map.removeLayer(baseLayerRef.current);
            baseLayerRef.current = null;
        }

        const cfg = BASE_LAYER_CONFIGS[baseLayer];
        if (cfg) {
            const tileLayer = new TileLayer({
                source: new XYZ({
                    url: cfg.url.replace('{s}', 'a'),
                    attributions: cfg.attribution,
                    minZoom: cfg.minZoom,
                    maxZoom: cfg.maxZoom,
                }),
            });
            baseLayerRef.current = tileLayer;
            map.getLayers().insertAt(0, tileLayer);
            map.getView().setMinZoom(cfg.minZoom);
            const currentZoom = map.getView().getZoom() || 0;
            if (currentZoom < cfg.minZoom) map.getView().setZoom(cfg.minZoom);
        }
    }, [baseLayer, map]);

    return null;
};

// Camada GeoJSON
const GeoJSONLayer = ({ layer, visible, map }: { layer: LayerConfig; visible: boolean; map: OLMap | null }) => {
    const vectorLayerRef = useRef<VectorLayer<VectorSource> | null>(null);
    const popupOverlayRef = useRef<Overlay | null>(null);
    const selectedFeatureRef = useRef<any>(null);

    // Cria overlay com popup estilo Apple
    useEffect(() => {
        if (!map) return;

        // Container externo (popup + seta)
        const wrapper = document.createElement('div');
        wrapper.style.cssText = 'position:relative;pointer-events:auto;filter:drop-shadow(0 8px 32px rgba(0,0,0,0.18)) drop-shadow(0 2px 8px rgba(0,0,0,0.10));';

        // Card glassmorphism
        const card = document.createElement('div');
        card.id = `popup-card-${layer.id}`;
        card.style.cssText = [
            'min-width:190px',
            'max-width:300px',
            'background:rgba(255,255,255,0.88)',
            'backdrop-filter:blur(28px) saturate(200%)',
            '-webkit-backdrop-filter:blur(28px) saturate(200%)',
            'border:1px solid rgba(255,255,255,0.6)',
            'border-radius:16px',
            'overflow:hidden',
            `font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text',system-ui,sans-serif`,
            'display:none',
        ].join(';');

        // Seta para baixo (aponta pro ponto clicado)
        const arrow = document.createElement('div');
        arrow.style.cssText = [
            'width:0',
            'height:0',
            'border-left:9px solid transparent',
            'border-right:9px solid transparent',
            'border-top:10px solid rgba(255,255,255,0.88)',
            'margin:0 auto',
            'display:none',
        ].join(';');

        wrapper.appendChild(card);
        wrapper.appendChild(arrow);

        const overlay = new Overlay({
            element: wrapper,
            positioning: 'bottom-center',
            offset: [0, -4],
            stopEvent: true,
            autoPan: { animation: { duration: 200 } },
        });
        popupOverlayRef.current = overlay;
        map.addOverlay(overlay);

        const closeThisPopup = () => {
            overlay.setPosition(undefined);
            card.style.display = 'none';
            arrow.style.display = 'none';
            // Limpa seleção
            selectedFeatureRef.current = null;
            vectorLayerRef.current?.changed();
        };

        // Fechar ao clicar no X
        wrapper.addEventListener('click', (e) => {
            if ((e.target as HTMLElement).dataset.close) closeThisPopup();
        });

        // Fechar quando outro popup abrir
        const mapEl = map.getTargetElement();
        const onOtherPopup = (e: Event) => {
            if ((e as CustomEvent).detail !== layer.id) {
                closeThisPopup();
                selectedFeatureRef.current = null;
                vectorLayerRef.current?.changed();
            }
        };
        mapEl.addEventListener('geojson-popup-open', onOtherPopup);

        return () => {
            if (map) map.removeOverlay(overlay);
            mapEl.removeEventListener('geojson-popup-open', onOtherPopup);
        };

    }, [map, layer.id]);

    // Carrega o arquivo
    useEffect(() => {
        if (!map) return;
        let cancelled = false;

        fetch(`${import.meta.env.BASE_URL}Produtos/${encodeURIComponent(layer.file)}`)
            .then(r => { if (!r.ok) throw new Error('not found'); return r.json(); })
            .then(data => {
                if (cancelled) return;
                const needsReproject = detectNeedsReproject(data);
                const dataProjection = needsReproject ? UTM_PROJECTION : GEOGRAPHIC_PROJECTION;

                const format = new GeoJSON();
                const features = format.readFeatures(data, {
                    dataProjection,
                    featureProjection: DEFAULT_PROJECTION,
                });

                const source = new VectorSource({ features });
                const vectorLayer = new VectorLayer({
                    source,
                    style: (feature) => {
                        const geometryType = feature.getGeometry()?.getType();
                        let type: 'polygon' | 'line' | 'point' = 'polygon';
                        if (geometryType === 'LineString' || geometryType === 'MultiLineString') type = 'line';
                        else if (geometryType === 'Point' || geometryType === 'MultiPoint') type = 'point';
                        // Destaque na feature selecionada — estilo Apple: fill visível + halo branco
                        const isSelected = feature === selectedFeatureRef.current;
                        if (isSelected) {
                            if (type === 'line') {
                                return [
                                    new Style({ stroke: new Stroke({ color: '#ffffff', width: 6 }) }),
                                    new Style({ stroke: new Stroke({ color: layer.color, width: 3.5 }) }),
                                ];
                            } else if (type === 'point') {
                                return [
                                    new Style({
                                        image: new CircleStyle({
                                            radius: 11,
                                            fill: new Fill({ color: '#ffffff99' }),
                                            stroke: new Stroke({ color: '#ffffff', width: 0 }),
                                        }),
                                    }),
                                    new Style({
                                        image: new CircleStyle({
                                            radius: 8,
                                            fill: new Fill({ color: layer.color }),
                                            stroke: new Stroke({ color: '#ffffff', width: 2 }),
                                        }),
                                    }),
                                ];
                            } else {
                                return [
                                    new Style({ stroke: new Stroke({ color: '#ffffff', width: 5 }) }),
                                    new Style({
                                        stroke: new Stroke({ color: layer.color, width: 2.5 }),
                                        fill: new Fill({ color: layer.color + '66' }),
                                    }),
                                ];
                            }
                        }
                        return getFeatureStyle(layer.color, type);
                    },
                    visible,
                });

                map.addLayer(vectorLayer);
                vectorLayerRef.current = vectorLayer;
            })
            .catch(() => { /* arquivo ainda não existe */ });

        return () => {
            cancelled = true;
            if (vectorLayerRef.current && map) map.removeLayer(vectorLayerRef.current);
        };
    }, [layer.file, layer.color, layer.label, map]);

    // Listener de clique no mapa para este layer
    useEffect(() => {
        if (!map) return;

        const UNITS: Record<string, string> = {
            area: ' m²', comprimento: ' m', length: ' m',
            perimetro: ' m', perimeter: ' m', extensao: ' m',
            altura: ' m', height: ' m', largura: ' m', width: ' m',
        };
        const getUnit = (key: string) => UNITS[key.toLowerCase()] ?? '';

        const handleClick = (evt: any) => {
            if (!vectorLayerRef.current || !popupOverlayRef.current) return;
            const overlay = popupOverlayRef.current;
            const wrapper = overlay.getElement() as HTMLDivElement;
            const card = wrapper.querySelector(`#popup-card-${layer.id}`) as HTMLDivElement;
            const arrow = wrapper.children[1] as HTMLDivElement;

            const feature = map.forEachFeatureAtPixel(
                evt.pixel,
                (feat) => feat,
                { layerFilter: (l) => l === vectorLayerRef.current }
            );

            if (feature) {
                const props = feature.getProperties();
                const entries = Object.entries(props).filter(
                    ([k, v]) => v !== null && v !== undefined && v !== ''
                        && String(v).toLowerCase() !== 'null'
                        && !['geometry', 'layer', 'style', 'feature'].includes(k)
                );
                if (entries.length === 0) return;

                const rows = entries.map(([k, v]) => `
                    <div style="display:flex;justify-content:space-between;align-items:baseline;gap:12px;padding:5px 0;border-bottom:1px solid rgba(0,0,0,0.05)">
                        <span style="font-size:11px;font-weight:600;color:#8e8e93;text-transform:uppercase;letter-spacing:.05em;white-space:nowrap;flex-shrink:0">${k}</span>
                        <span style="font-size:12px;font-weight:500;color:#1c1c1e;text-align:right;word-break:break-word">${v}${getUnit(k)}</span>
                    </div>`).join('');

                card.innerHTML = `
                    <div style="height:3px;background:${layer.color};border-radius:16px 16px 0 0"></div>
                    <div style="padding:12px 14px 10px">
                        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
                            <span style="font-size:13px;font-weight:700;color:#1c1c1e;letter-spacing:-.01em">${layer.label}</span>
                            <button data-close="1" style="background:rgba(120,120,128,0.16);border:none;border-radius:50%;width:20px;height:20px;cursor:pointer;display:flex;align-items:center;justify-content:center;flex-shrink:0;padding:0;font-size:12px;color:#636366;line-height:1">✕</button>
                        </div>
                        <div style="display:flex;flex-direction:column">${rows}</div>
                    </div>`;

                card.style.display = 'block';
                arrow.style.display = 'block';
                arrow.style.borderTopColor = layer.color;

                // Avisa outros layers para fechar seus popups
                map.getTargetElement().dispatchEvent(
                    new CustomEvent('geojson-popup-open', { detail: layer.id })
                );

                // Marca feature selecionada e redesenha
                selectedFeatureRef.current = feature;
                vectorLayerRef.current?.changed();

                const geom = feature.getGeometry();
                if (geom) overlay.setPosition(evt.coordinate);
            } else {
                // Clicou no vazio — limpa seleção deste layer
                selectedFeatureRef.current = null;
                vectorLayerRef.current?.changed();
            }
        };

        // Cursor pointer ao passar sobre feature
        const handlePointerMove = (evt: any) => {
            if (!vectorLayerRef.current) return;
            const hit = map.hasFeatureAtPixel(evt.pixel, {
                layerFilter: (l) => l === vectorLayerRef.current,
            });
            map.getTargetElement().style.cursor = hit ? 'pointer' : '';
        };

        map.on('singleclick', handleClick);
        map.on('pointermove', handlePointerMove);
        return () => {
            map.un('singleclick', handleClick);
            map.un('pointermove', handlePointerMove);
        };
    }, [map, layer.id, layer.color, layer.label]);

    // Controla visibilidade
    useEffect(() => {
        if (vectorLayerRef.current) vectorLayerRef.current.setVisible(visible);
        // Esconde popup se camada ficar invisível
        if (!visible && popupOverlayRef.current) {
            popupOverlayRef.current.setPosition(undefined);
            const wrapper = popupOverlayRef.current.getElement() as HTMLDivElement | null;
            if (wrapper) {
                const card = wrapper.querySelector(`#popup-card-${layer.id}`) as HTMLDivElement | null;
                const arrow = wrapper.children[1] as HTMLDivElement | null;
                if (card) card.style.display = 'none';
                if (arrow) arrow.style.display = 'none';
            }
        }
    }, [visible, layer.id]);

    return null;
};

// Camada de tiles XYZ
const TileLayerComp = ({ layer, visible, map }: { layer: LayerConfig; visible: boolean; map: OLMap | null }) => {
    const tileLayerRef = useRef<TileLayer<XYZ> | null>(null);

    useEffect(() => {
        if (!map || !layer.tileUrl) return;
        const tileLayer = new TileLayer({
            source: new XYZ({
                url: layer.tileUrl,
                minZoom: layer.minZoom ?? 16,
                maxZoom: layer.maxZoom ?? 21,
            }),
            opacity: layer.opacity ?? 0.85,
            visible: visible,
        });
        tileLayerRef.current = tileLayer;
        map.addLayer(tileLayer);

        return () => {
            if (tileLayerRef.current && map) map.removeLayer(tileLayerRef.current);
        };
    }, [layer.tileUrl, layer.opacity, layer.minZoom, layer.maxZoom, map]);

    useEffect(() => {
        if (tileLayerRef.current) tileLayerRef.current.setVisible(visible);
    }, [visible]);

    return null;
};

// Camada raster GeoTIFF (WebGL nativo do OpenLayers)
const GeoTIFFLayer = ({ layer, visible, map, onLoadingChange }: { layer: LayerConfig; visible: boolean; map: OLMap | null; onLoadingChange?: (msg: string | null) => void }) => {
    const rasterLayerRef = useRef<WebGLTileLayer | null>(null);

    useEffect(() => {
        if (!map || (!layer.url && !layer.file)) return;
        let cancelled = false;

        const src = (layer.file
            ? `${import.meta.env.BASE_URL}Produtos/${encodeURIComponent(layer.file)}`
            : null) ?? layer.url!;

        onLoadingChange?.('⏳ Carregando ortofoto…');

        const source = new GeoTIFFSource({
            sources: [{ url: src }],
            convertToRGB: true,
        });

        const rasterLayer = new WebGLTileLayer({
            source,
            opacity: layer.opacity ?? 0.85,
            visible,
        });

        // Limpa o aviso após o primeiro render
        rasterLayer.once('postrender', () => {
            if (!cancelled) onLoadingChange?.(null);
        });

        // Erro de tile
        source.on('tileloaderror', () => {
            if (!cancelled) onLoadingChange?.('❌ Erro ao carregar ortofoto');
        });

        rasterLayerRef.current = rasterLayer;
        map.addLayer(rasterLayer);

        return () => {
            cancelled = true;
            if (rasterLayerRef.current && map) {
                map.removeLayer(rasterLayerRef.current);
                rasterLayerRef.current.dispose();
                rasterLayerRef.current = null;
            }
            onLoadingChange?.(null);
        };
    }, [layer.url, layer.file, layer.opacity, layer.id, map, onLoadingChange]);

    useEffect(() => {
        if (rasterLayerRef.current) rasterLayerRef.current.setVisible(visible);
    }, [visible]);

    return null;
};

// ─── Scale bar ────────────────────────────────────────────────────────────────
const ScaleControlComponent = ({ map, isMobile, footerHidden, hidden }: { map: OLMap | null; isMobile?: boolean; footerHidden?: boolean; hidden?: boolean }) => {
    const [scaleInfo, setScaleInfo] = useState<{ px: number; label: string } | null>(null);

    useEffect(() => {
        if (!map) return;

        const BAR_PX = 100;

        const update = () => {
            const view = map.getView();
            const res = view.getResolution();
            if (!res) return;
            const meters = res * BAR_PX;
            const STEPS = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000];
            const step = [...STEPS].reverse().find(s => s <= meters) ?? STEPS[0];
            const label = step >= 1000 ? `${step / 1000} km` : `${step} m`;
            setScaleInfo({ px: BAR_PX, label });
        };

        map.getView().on('change:resolution', update);
        map.getView().on('change:center', update);
        update();

        return () => {
            map.getView().un('change:resolution', update);
            map.getView().un('change:center', update);
        };
    }, [map]);

    if (!scaleInfo) return null;

    // No mobile usa fixed (acompanha o viewport visual do Safari) com safe-area-inset
    // No desktop usa absolute dentro do container do mapa
    const mobileStyle: React.CSSProperties = isMobile ? {
        position: 'fixed',
        bottom: footerHidden
            ? 'calc(16px + env(safe-area-inset-bottom, 0px))'
            : 'calc(130px + env(safe-area-inset-bottom, 0px))',
        left: '10px',
    } : {
        position: 'absolute',
        bottom: '28px',
        left: '10px',
    };

    return (
        <div style={{
            ...mobileStyle,
            zIndex: 1000, pointerEvents: 'none',
            opacity: hidden ? 0 : 1,
            transition: 'opacity 0.2s ease',
            visibility: hidden ? 'hidden' : 'visible',
            fontFamily: "-apple-system,BlinkMacSystemFont,'SF Pro Text',sans-serif",
            fontSize: '11px', fontWeight: 500,
            color: '#1c1c1e',
        }}>
            <div style={{
                background: 'rgba(255,255,255,0.78)',
                backdropFilter: 'blur(16px) saturate(180%)',
                WebkitBackdropFilter: 'blur(16px) saturate(180%)',
                border: '1px solid rgba(255,255,255,0.6)',
                borderRadius: '8px',
                padding: '4px 8px 5px',
                boxShadow: '0 2px 8px rgba(0,0,0,0.10)',
                display: 'inline-flex', flexDirection: 'column', alignItems: 'center', gap: '3px',
            }}>
                <span>{scaleInfo.label}</span>
                {/* barra */}
                <div style={{ width: '100px', height: '4px', borderRadius: '2px', background: '#1c1c1e' }} />
            </div>
        </div>
    );
};

// ─── Coordenadas do cursor ────────────────────────────────────────────────────
const _sf = "-apple-system,BlinkMacSystemFont,'SF Pro Text',sans-serif";
const _mono = "'SF Mono','Fira Mono',monospace";

const CoordsListener = ({ map, onMove, onOut }: { map: OLMap | null; onMove: (lat: number, lng: number) => void; onOut: () => void }) => {
    useEffect(() => {
        if (!map) return;
        const handleMove = (event: any) => {
            const coords = map.getCoordinateFromPixel(event.pixel);
            if (coords) {
                const [lon, lat] = transform(coords, DEFAULT_PROJECTION, GEOGRAPHIC_PROJECTION);
                onMove(lat, lon);
            }
        };
        const handleOut = () => onOut();
        map.on('pointermove', handleMove);
        (map as any).on('pointerleave', handleOut);
        return () => {
            map.un('pointermove', handleMove);
            (map as any).un('pointerleave', handleOut);
        };
    }, [map, onMove, onOut]);
    return null;
};

// Painel visual de coordenadas
const CoordsPanel = ({ coords, collapsed, onToggle, hidden }: {
    coords: { lat: number; lng: number } | null;
    collapsed: boolean;
    onToggle: () => void;
    hidden?: boolean;
}) => {
    const utm = coords ? proj4('EPSG:4326', 'EPSG:31982', [coords.lng, coords.lat]) : null;
    const easting = utm ? `E ${utm[0].toFixed(1)}m` : '—';
    const northing = utm ? `N ${utm[1].toFixed(1)}m` : '—';
    const latStr = coords ? `${coords.lat >= 0 ? 'N' : 'S'} ${Math.abs(coords.lat).toFixed(6)}°` : '—';
    const lngStr = coords ? `${coords.lng >= 0 ? 'L' : 'O'} ${Math.abs(coords.lng).toFixed(6)}°` : '—';

    return (
        <div style={{
            position: 'absolute', bottom: '36px', right: '0', zIndex: 1000,
            display: hidden ? 'none' : 'flex', alignItems: 'stretch',
            transform: collapsed ? 'translateX(calc(100% - 26px))' : 'translateX(0)',
            transition: 'transform 0.25s ease',
            pointerEvents: 'auto',
        }}>
            <button onClick={onToggle} style={{
                width: '26px', flexShrink: 0,
                background: 'rgba(255,255,255,0.97)',
                backdropFilter: 'blur(20px) saturate(180%)',
                WebkitBackdropFilter: 'blur(20px) saturate(180%)',
                border: '1px solid rgba(0,0,0,0.08)',
                borderRight: 'none',
                borderRadius: '10px 0 0 10px',
                cursor: 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                boxShadow: '-2px 0 8px rgba(0,0,0,0.06)',
            }}>
                <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                    {collapsed
                        ? <polyline points="7,2 3,5 7,8" stroke="#8e8e93" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                        : <polyline points="3,2 7,5 3,8" stroke="#8e8e93" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                    }
                </svg>
            </button>
            <div style={{
                background: 'rgba(255,255,255,0.97)',
                backdropFilter: 'blur(20px) saturate(180%)',
                WebkitBackdropFilter: 'blur(20px) saturate(180%)',
                border: '1px solid rgba(0,0,0,0.08)',
                borderRadius: '0 0 0 0',
                padding: '10px 14px',
                boxShadow: '0 4px 24px rgba(0,0,0,0.12),0 1px 4px rgba(0,0,0,0.08)',
                width: '260px',
            }}>
                <div style={{ fontSize: '10px', fontWeight: 600, letterSpacing: '0.08em', color: '#8e8e93', fontFamily: _sf, textTransform: 'uppercase', marginBottom: '8px' }}>
                    Posição do cursor
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '28px 106px 106px', rowGap: '5px', alignItems: 'baseline' }}>
                    <span style={{ fontSize: '10px', fontWeight: 600, color: '#8e8e93', fontFamily: _sf }}>UTM</span>
                    <span style={{ fontSize: '12px', fontWeight: 500, color: '#1c1c1e', fontFamily: _mono, letterSpacing: '0.02em' }}>{easting}</span>
                    <span style={{ fontSize: '12px', fontWeight: 500, color: '#1c1c1e', fontFamily: _mono, letterSpacing: '0.02em', paddingLeft: '6px' }}>{northing}</span>
                    <span style={{ fontSize: '10px', fontWeight: 600, color: '#8e8e93', fontFamily: _sf }}>Geo</span>
                    <span style={{ fontSize: '12px', fontWeight: 500, color: '#1c1c1e', fontFamily: _mono, letterSpacing: '0.02em' }}>{latStr}</span>
                    <span style={{ fontSize: '12px', fontWeight: 500, color: '#1c1c1e', fontFamily: _mono, letterSpacing: '0.02em', paddingLeft: '6px' }}>{lngStr}</span>
                </div>
            </div>
        </div>
    );
};

// ─── Comparação de mapa (swipe) ───────────────────────────────────────────────
const IPPUC_CADASTRAL_URL = 'https://geocuritiba.ippuc.org.br/server/rest/services/GeoCuritiba/Publico_GeoCuritiba_MapaCadastral/MapServer';
const IPPUC_BASE_CART_URL = 'https://geocuritiba.ippuc.org.br/server/rest/services/GeoCuritiba/Publico_Interno_GeoCuritiba_BaseCartografica_para_MC/MapServer';

// Extent aproximado da ortofoto (2 quadras) — [minLon, minLat, maxLon, maxLat] WGS84
const ORTOFOTO_EXTENT_LONLAT = [-49.244, -25.467, -49.222, -25.449] as const;

// Builds all IPPUC dynamic-layer JSON strings for a given color scheme
function buildIppucLayerSets(red: boolean) {
    const lq = red ? [220, 10, 0, 230] : [255, 210, 0, 230];  // quadras border
    const lf = red ? [210, 10, 0, 45] : [255, 215, 0, 45];   // lotes fill
    const ls = red ? [180, 0, 0, 235] : [230, 185, 0, 235];  // lotes stroke
    const ac = red ? [255, 60, 60, 215] : [255, 20, 200, 210]; // arruamento
    const df = red ? [175, 0, 0, 30] : [255, 220, 0, 25];   // diretriz fill
    const ds = red ? [150, 0, 0, 170] : [210, 175, 0, 180];  // diretriz stroke
    const ef = red ? [200, 0, 0, 60] : [0, 200, 255, 60];   // edificações fill
    const es = red ? [160, 0, 0, 245] : [0, 160, 240, 245];  // edificações stroke
    const vf = red ? [215, 60, 0, 55] : [120, 235, 0, 55];   // área verde fill
    const vs = red ? [185, 30, 0, 225] : [85, 195, 0, 225];   // área verde stroke
    const pf = red ? [255, 0, 80, 65] : [160, 80, 255, 65];  // piscina fill
    const ps = red ? [220, 0, 50, 235] : [125, 45, 230, 235]; // piscina stroke
    const jf = red ? [235, 120, 0, 45] : [185, 255, 50, 45];  // jardim fill
    const js = red ? [200, 90, 0, 200] : [150, 220, 15, 200]; // jardim stroke
    return {
        cadastral: JSON.stringify([
            { id: 0, source: { type: 'mapLayer', mapLayerId: 1 }, showLabels: false, drawingInfo: { renderer: { type: 'simple', symbol: { type: 'esriSFS', style: 'esriSFSNull', color: [0, 0, 0, 0], outline: { type: 'esriSLS', style: 'esriSLSSolid', color: [160, 160, 160, 100], width: 0.5 } } }, labelingInfo: [] } },
            { id: 1, source: { type: 'mapLayer', mapLayerId: 2 }, showLabels: false, drawingInfo: { renderer: { type: 'simple', symbol: { type: 'esriSFS', style: 'esriSFSNull', color: [0, 0, 0, 0], outline: { type: 'esriSLS', style: 'esriSLSSolid', color: [150, 150, 150, 80], width: 0.5 } } }, labelingInfo: [] } },
            { id: 2, source: { type: 'mapLayer', mapLayerId: 3 }, showLabels: false, drawingInfo: { renderer: { type: 'simple', symbol: { type: 'esriSFS', style: 'esriSFSNull', color: [0, 0, 0, 0], outline: { type: 'esriSLS', style: 'esriSLSSolid', color: [140, 140, 140, 60], width: 0.5 } } }, labelingInfo: [] } },
            { id: 3, source: { type: 'mapLayer', mapLayerId: 17 }, showLabels: false, drawingInfo: { renderer: { type: 'simple', symbol: { type: 'esriSFS', style: 'esriSFSNull', color: [0, 0, 0, 0], outline: { type: 'esriSLS', style: 'esriSLSSolid', color: lq, width: 2.5 } } }, labelingInfo: [] } },
            { id: 4, source: { type: 'mapLayer', mapLayerId: 15 }, showLabels: false, drawingInfo: { renderer: { type: 'simple', symbol: { type: 'esriSFS', style: 'esriSFSSolid', color: lf, outline: { type: 'esriSLS', style: 'esriSLSSolid', color: ls, width: 1.5 } } }, labelingInfo: [] } },
            { id: 5, source: { type: 'mapLayer', mapLayerId: 13 }, showLabels: false, drawingInfo: { renderer: { type: 'simple', symbol: { type: 'esriSFS', style: 'esriSFSSolid', color: df, outline: { type: 'esriSLS', style: 'esriSLSSolid', color: ds, width: 1 } } }, labelingInfo: [] } },
            { id: 6, source: { type: 'mapLayer', mapLayerId: 14 }, showLabels: false, drawingInfo: { renderer: { type: 'simple', symbol: { type: 'esriSFS', style: 'esriSFSSolid', color: df, outline: { type: 'esriSLS', style: 'esriSLSSolid', color: ds, width: 1 } } }, labelingInfo: [] } },
            { id: 7, source: { type: 'mapLayer', mapLayerId: 22 }, showLabels: false, drawingInfo: { renderer: { type: 'simple', symbol: { type: 'esriSFS', style: 'esriSFSSolid', color: [220, 0, 0, 40], outline: { type: 'esriSLS', style: 'esriSLSSolid', color: [180, 0, 0, 200], width: 1 } } }, labelingInfo: [] } },
            { id: 8, source: { type: 'mapLayer', mapLayerId: 38 }, showLabels: false, drawingInfo: { renderer: { type: 'simple', symbol: { type: 'esriSLS', style: 'esriSLSSolid', color: lq, width: 1.5 } }, labelingInfo: [] } },
            { id: 9, source: { type: 'mapLayer', mapLayerId: 39 }, showLabels: false, drawingInfo: { renderer: { type: 'simple', symbol: { type: 'esriSLS', style: 'esriSLSSolid', color: lq, width: 2 } }, labelingInfo: [] } },
        ]),
        arruamento: JSON.stringify([
            { id: 0, source: { type: 'mapLayer', mapLayerId: 11 }, showLabels: false, drawingInfo: { renderer: { type: 'simple', symbol: { type: 'esriSLS', style: 'esriSLSSolid', color: ac, width: 1.5 } }, labelingInfo: [] } },
        ]),
        edificacoes: JSON.stringify([
            { id: 0, source: { type: 'mapLayer', mapLayerId: 62 }, showLabels: false, drawingInfo: { renderer: { type: 'simple', symbol: { type: 'esriSFS', style: 'esriSFSSolid', color: ef, outline: { type: 'esriSLS', style: 'esriSLSSolid', color: es, width: 1.5 } } }, labelingInfo: [] } },
        ]),
        areaVerde: JSON.stringify([
            { id: 0, source: { type: 'mapLayer', mapLayerId: 57 }, showLabels: false, drawingInfo: { renderer: { type: 'simple', symbol: { type: 'esriSFS', style: 'esriSFSSolid', color: vf, outline: { type: 'esriSLS', style: 'esriSLSSolid', color: vs, width: 1 } } }, labelingInfo: [] } },
        ]),
        piscina: JSON.stringify([
            { id: 0, source: { type: 'mapLayer', mapLayerId: 14 }, showLabels: false, drawingInfo: { renderer: { type: 'simple', symbol: { type: 'esriSFS', style: 'esriSFSSolid', color: pf, outline: { type: 'esriSLS', style: 'esriSLSSolid', color: ps, width: 1 } } }, labelingInfo: [] } },
        ]),
        jardim: JSON.stringify([
            { id: 0, source: { type: 'mapLayer', mapLayerId: 59 }, showLabels: false, drawingInfo: { renderer: { type: 'simple', symbol: { type: 'esriSFS', style: 'esriSFSSolid', color: jf, outline: { type: 'esriSLS', style: 'esriSLSSolid', color: js, width: 0.8 } } }, labelingInfo: [] } },
        ]),
    };
}

// Legend group definitions — two color schemes
const IPPUC_GROUPS = [
    { id: 'cadastral', label: 'Lotes / Quadras', defColor: '#FFD700', redColor: '#DC0A00', type: 'polygon' as const },
    { id: 'arruamento', label: 'Arruamento', defColor: '#FF14C8', redColor: '#FF3C3C', type: 'line' as const },
    { id: 'edificacoes', label: 'Edificações', defColor: '#00C8FF', redColor: '#C80000', type: 'polygon' as const },
    { id: 'areaVerde', label: 'Área Verde', defColor: '#78EB00', redColor: '#DC3C00', type: 'polygon' as const },
    { id: 'piscina', label: 'Piscina', defColor: '#A050FF', redColor: '#FF0050', type: 'polygon' as const },
    { id: 'jardim', label: 'Jardim', defColor: '#B9FF32', redColor: '#F07800', type: 'polygon' as const },
] as const;

type IppucVisKey = typeof IPPUC_GROUPS[number]['id'];
type IppucVis = Record<IppucVisKey, boolean>;

const SwipeCompare = ({ map, active, panelOpen = false }: { map: OLMap | null; active: boolean; panelOpen?: boolean }) => {
    const swipeXRef = useRef(0.5);
    const [swipeX, setSwipeXState] = useState(0.5);
    const containerRef = useRef<HTMLDivElement>(null);
    const ippucLayersRef = useRef<Partial<Record<IppucVisKey, TileLayer<TileArcGISRest>>>>({});
    const [ippucVis, setIppucVis] = useState<IppucVis>({
        cadastral: true, arruamento: true, edificacoes: true, areaVerde: true, piscina: true, jardim: true,
    });
    const [redMode, setRedMode] = useState(false);
    const ippucVisRef = useRef(ippucVis);
    ippucVisRef.current = ippucVis;

    const updateSwipe = useCallback((ratio: number) => {
        swipeXRef.current = ratio;
        setSwipeXState(ratio);
        map?.render();
    }, [map]);

    useEffect(() => {
        if (!map || !active) return;
        const sets = buildIppucLayerSets(redMode);

        const makeLayer = (url: string, dynamicLayers: string, zIndex: number) => {
            const layer = new TileLayer({
                source: new TileArcGISRest({ url, params: { dynamicLayers } }),
                zIndex,
            });
            layer.on('prerender', (event: any) => {
                const ctx = event.context as CanvasRenderingContext2D;
                const mapSize = map.getSize()!;
                const swipeXPx = mapSize[0] * swipeXRef.current;
                const [minLon, minLat, maxLon, maxLat] = ORTOFOTO_EXTENT_LONLAT;
                const sw = map.getPixelFromCoordinate(fromLonLat([minLon, minLat]));
                const ne = map.getPixelFromCoordinate(fromLonLat([maxLon, maxLat]));
                const left = Math.max(swipeXPx, sw ? sw[0] : 0);
                const right = Math.min(mapSize[0], ne ? ne[0] : mapSize[0]);
                const top = Math.max(0, ne ? ne[1] : 0);
                const bottom = Math.min(mapSize[1], sw ? sw[1] : mapSize[1]);
                const tl = getRenderPixel(event, [left, top]);
                const tr = getRenderPixel(event, [right, top]);
                const br = getRenderPixel(event, [right, bottom]);
                const bl = getRenderPixel(event, [left, bottom]);
                ctx.save();
                ctx.beginPath();
                ctx.moveTo(tl[0], tl[1]); ctx.lineTo(tr[0], tr[1]);
                ctx.lineTo(br[0], br[1]); ctx.lineTo(bl[0], bl[1]);
                ctx.closePath(); ctx.clip();
            });
            layer.on('postrender', (event: any) => {
                (event.context as CanvasRenderingContext2D).restore();
            });
            map.addLayer(layer);
            return layer;
        };

        const layers: Partial<Record<IppucVisKey, TileLayer<TileArcGISRest>>> = {
            cadastral: makeLayer(IPPUC_CADASTRAL_URL, sets.cadastral, 5),
            arruamento: makeLayer(IPPUC_CADASTRAL_URL, sets.arruamento, 5),
            edificacoes: makeLayer(IPPUC_BASE_CART_URL, sets.edificacoes, 6),
            areaVerde: makeLayer(IPPUC_BASE_CART_URL, sets.areaVerde, 6),
            piscina: makeLayer(IPPUC_BASE_CART_URL, sets.piscina, 6),
            jardim: makeLayer(IPPUC_BASE_CART_URL, sets.jardim, 6),
        };
        ippucLayersRef.current = layers;
        // Apply current visibility immediately to newly created layers
        (Object.keys(ippucVisRef.current) as IppucVisKey[]).forEach(k => {
            layers[k]?.setVisible(ippucVisRef.current[k]);
        });

        return () => {
            Object.values(layers).forEach(l => { map.removeLayer(l!); l!.dispose(); });
            ippucLayersRef.current = {};
        };
    }, [map, active, redMode]);

    // Sync visibility state → OL layer visibility
    useEffect(() => {
        (Object.keys(ippucVis) as IppucVisKey[]).forEach(k => {
            ippucLayersRef.current[k]?.setVisible(ippucVis[k]);
        });
        map?.render();
    }, [ippucVis, map]);

    const onPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
        const startClientX = e.clientX;
        const containerWidth = containerRef.current?.getBoundingClientRect().width ?? 1;
        const startRatio = swipeXRef.current;

        const onMove = (me: PointerEvent) => {
            const delta = (me.clientX - startClientX) / containerWidth;
            updateSwipe(Math.max(0.05, Math.min(0.95, startRatio + delta)));
        };
        const onUp = () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        e.preventDefault();
    }, [updateSwipe]);

    if (!active) return null;

    const pct = `${swipeX * 100}%`;
    return (
        <div ref={containerRef} style={{ position: 'absolute', inset: 0, zIndex: 10, pointerEvents: 'none' }}>
            {/* linha divisória */}
            <div style={{
                position: 'absolute', top: 0, bottom: 0,
                left: pct, transform: 'translateX(-50%)',
                width: '2px',
                background: 'rgba(255,255,255,0.92)',
                boxShadow: '0 0 8px rgba(0,0,0,0.45)',
                pointerEvents: 'none',
            }} />
            {/* alça de arraste */}
            <div
                onPointerDown={onPointerDown}
                style={{
                    position: 'absolute', top: '50%', left: pct,
                    transform: 'translate(-50%, -50%)',
                    width: '44px', height: '44px', borderRadius: '50%',
                    background: '#fff',
                    boxShadow: '0 2px 14px rgba(0,0,0,0.28), 0 1px 4px rgba(0,0,0,0.14)',
                    cursor: 'ew-resize', pointerEvents: 'auto',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    userSelect: 'none', touchAction: 'none',
                }}
            >
                <svg width="22" height="12" viewBox="0 0 22 12" fill="none">
                    <path d="M5 6H1M1 6L3.5 3.5M1 6L3.5 8.5" stroke="#555" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                    <path d="M17 6H21M21 6L18.5 3.5M21 6L18.5 8.5" stroke="#555" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                    <line x1="11" y1="1" x2="11" y2="11" stroke="#bbb" strokeWidth="1.5" strokeLinecap="round" />
                </svg>
            </div>
            {/* legenda IPPUC — painel direito, abaixo da legenda principal se aberta */}
            <div style={{
                position: 'absolute',
                top: panelOpen ? 275 : 16,
                right: 12,
                background: 'rgba(255,255,255,0.88)',
                backdropFilter: 'blur(16px)',
                WebkitBackdropFilter: 'blur(16px)',
                border: '1px solid rgba(0,0,0,0.09)',
                borderRadius: '12px',
                padding: '8px 12px',
                boxShadow: '0 4px 20px rgba(0,0,0,0.13)',
                pointerEvents: 'auto',
                minWidth: '152px',
                userSelect: 'none',
                transition: 'top 0.2s',
            }}>
                <div style={{ fontSize: '9px', fontWeight: 700, letterSpacing: '0.09em', color: '#8e8e93', textTransform: 'uppercase', marginBottom: '6px', fontFamily: '-apple-system,sans-serif' }}>
                    Mapa Cadastral IPPUC
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                    {IPPUC_GROUPS.map(g => {
                        const on = ippucVis[g.id];
                        const color = redMode ? g.redColor : g.defColor;
                        return (
                            <div key={g.id} style={{ display: 'flex', alignItems: 'center', gap: '7px', cursor: 'pointer', opacity: on ? 1 : 0.42, transition: 'opacity 0.15s' }} onClick={() => setIppucVis(v => ({ ...v, [g.id]: !v[g.id] }))}>
                                {g.type === 'line'
                                    ? <div style={{ width: '18px', height: '3px', borderRadius: '2px', background: color, flexShrink: 0 }} />
                                    : <div style={{ width: '14px', height: '14px', borderRadius: '3px', background: color + '55', border: `1.5px solid ${color}`, flexShrink: 0 }} />
                                }
                                <span style={{ fontSize: '11px', fontWeight: 500, color: '#1c1c1e', fontFamily: '-apple-system,sans-serif', flex: 1 }}>{g.label}</span>
                                <button
                                    onClick={e => { e.stopPropagation(); setIppucVis(v => ({ ...v, [g.id]: !v[g.id] })); }}
                                    style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '2px 3px', color: on ? '#3b82f6' : '#c7c7cc', fontSize: '11px', display: 'flex', alignItems: 'center', flexShrink: 0 }}
                                    title={on ? 'Ocultar camada' : 'Mostrar camada'}
                                >
                                    <FontAwesomeIcon icon={on ? faEye : faEyeSlash} />
                                </button>
                            </div>
                        );
                    })}
                </div>
                <button
                    onClick={() => setRedMode(r => !r)}
                    style={{
                        marginTop: '8px', width: '100%',
                        padding: '4px 8px', fontSize: '10px', fontWeight: 600,
                        borderRadius: '8px',
                        border: '1px solid ' + (redMode ? '#BB0000' : 'rgba(0,0,0,0.14)'),
                        background: redMode ? 'rgba(190,0,0,0.10)' : 'rgba(0,0,0,0.04)',
                        color: redMode ? '#BB0000' : '#777',
                        cursor: 'pointer', fontFamily: '-apple-system,sans-serif',
                        letterSpacing: '0.03em',
                    }}
                >
                    {redMode ? '● Tons de Vermelho' : '○ Tons de Vermelho'}
                </button>
            </div>
        </div>
    );
};

// ─── Componente principal Map ─────────────────────────────────────────────────
interface MapProps {
    baseLayer: string;
    layers: LayerConfig[];
    layerVisibility: Record<string, boolean>;
    legendVisible?: boolean;
    downloadVisible?: boolean;
    attrVisible?: boolean;
    reportsVisible?: boolean;
    onToggleLayer?: (id: string) => void;
    sidebarOpen?: boolean;
    footerHidden?: boolean;
    compareMode?: boolean;
}

const Map = ({ baseLayer, layers, layerVisibility, legendVisible = true, downloadVisible = false, attrVisible = false, reportsVisible = false, onToggleLayer, sidebarOpen = false, footerHidden = true, compareMode = false }: MapProps) => {
    const mapRef = useRef<HTMLDivElement>(null);
    const olMapRef = useRef<OLMap | null>(null);
    const [olMap, setOlMap] = useState<OLMap | null>(null);
    const [rasterLoading, setRasterLoading] = useState<string | null>(null);
    const [cursorCoords, setCursorCoords] = useState<{ lat: number; lng: number } | null>(null);
    const [coordsCollapsed, setCoordsCollapsed] = useState(false);
    const { isMobile } = useBreakpoint();

    const attribution = BASE_LAYER_CONFIGS[baseLayer]?.attribution ?? '';
    const isError = rasterLoading?.startsWith('❌');

    const handleCoordsMove = useCallback((lat: number, lng: number) => setCursorCoords({ lat, lng }), []);
    const handleCoordsOut = useCallback(() => setCursorCoords(null), []);

    useEffect(() => {
        if (sidebarOpen) setCoordsCollapsed(true);
    }, [sidebarOpen]);

    // Inicializa o mapa
    useEffect(() => {
        if (!mapRef.current) return;

        const center = fromLonLat([-49.227255, -25.456668]);
        const olMap = new OLMap({
            target: mapRef.current,
            layers: [],
            view: new View({
                center: center,
                zoom: isMobile ? 18 : 19,
                maxZoom: 23,
                minZoom: 1,
                projection: DEFAULT_PROJECTION,
            }),
            controls: defaultControls({ zoom: false, attribution: false, rotate: false }),
        });

        olMapRef.current = olMap;
        setOlMap(olMap);
        return () => {
            if (olMapRef.current) {
                olMapRef.current.setTarget(undefined);
                olMapRef.current.dispose();
                olMapRef.current = null;
                setOlMap(null);
            }
        };
    }, []);

    return (
        <div className={`relative h-full w-full${isMobile && !footerHidden ? ' has-footer' : ''}`}>
            <div ref={mapRef} style={{ height: '100%', width: '100%' }} className="z-0" />

            <BaseLayerController baseLayer={baseLayer} map={olMap} />
            <ScaleControlComponent map={olMap} isMobile={isMobile} footerHidden={footerHidden} hidden={sidebarOpen} />
            <DrawingToolbar map={olMap} hidden={sidebarOpen} />
            {!isMobile && <CoordsListener map={olMap} onMove={handleCoordsMove} onOut={handleCoordsOut} />}

            {layers.filter(l => !l.downloadOnly).map(layer => (
                layer.type === 'tiles'
                    ? <TileLayerComp key={layer.id} layer={layer} visible={layerVisibility[layer.id] ?? true} map={olMap} />
                    : layer.type === 'raster'
                        ? <GeoTIFFLayer key={layer.id} layer={layer} visible={layerVisibility[layer.id] ?? true} map={olMap} onLoadingChange={setRasterLoading} />
                        : <GeoJSONLayer key={layer.id} layer={layer} visible={layerVisibility[layer.id] ?? true} map={olMap} />
            ))}

            <SwipeCompare map={olMap} active={compareMode} panelOpen={!isMobile && (legendVisible || downloadVisible || attrVisible || reportsVisible)} />

            {!isMobile && <CoordsPanel coords={cursorCoords} collapsed={coordsCollapsed} onToggle={() => setCoordsCollapsed(c => !c)} hidden={sidebarOpen} />}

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

            {isMobile
                ? <MapPanelSheet layers={layers} layerVisibility={layerVisibility} onToggleLayer={onToggleLayer} legendVisible={!!legendVisible} downloadVisible={!!downloadVisible} attrVisible={!!attrVisible} reportsVisible={!!reportsVisible} />
                : (legendVisible || downloadVisible || attrVisible || reportsVisible) && <MapPanel layers={layers} layerVisibility={layerVisibility} onToggleLayer={onToggleLayer} legendVisible={!!legendVisible} downloadVisible={!!downloadVisible} attrVisible={!!attrVisible} reportsVisible={!!reportsVisible} />
            }

            <div
                style={{
                    position: 'absolute', bottom: 0, right: 0, zIndex: 1000,
                    display: sidebarOpen ? 'none' : undefined,
                    background: isMobile ? 'rgba(255,255,255,0.35)' : 'rgba(255,255,255,0.75)',
                    backdropFilter: 'blur(4px)',
                    fontSize: isMobile ? '9px' : '11px',
                    color: isMobile ? '#aaa' : '#444',
                    padding: isMobile ? '1px 4px' : '2px 6px',
                    borderTopLeftRadius: '4px', pointerEvents: 'none',
                }}
                dangerouslySetInnerHTML={{ __html: attribution }}
            />
        </div>
    );
};

export default Map;