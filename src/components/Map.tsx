import { useCallback, useEffect, useRef, useState, useMemo, createContext, useContext } from 'react';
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
import { Style, Stroke, Fill, Circle as CircleStyle, Text as OLText } from 'ol/style';
import { defaults as defaultControls } from 'ol/control';
import Overlay from 'ol/Overlay';
import { getRenderPixel } from 'ol/render';
import proj4 from 'proj4';
import { register } from 'ol/proj/proj4';
import MapPanel from './MapPanel';
import { LegendContent, DownloadContent, ReportsContent, AttrContent } from './panel/PanelContent';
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

// Formata valor para popup: números com sempre 3 casas decimais, inteiros sem casas
function formatVal(v: any): string {
    const n = Number(v);
    if (!isNaN(n) && v !== '' && v !== null && v !== undefined) {
        return Number.isInteger(n) ? String(n) : n.toFixed(3);
    }
    return String(v);
}

// Unidades de medida para campos comuns (chave em minúsculas)
const FIELD_UNITS: Record<string, string> = {
    area: ' m²',
    comprimento: ' m', length: ' m',
    perimetro: ' m', perimeter: ' m', extensao: ' m',
    altura: ' m', height: ' m', largura: ' m', width: ' m',
    elevation: ' m', altitude: ' m', cota: ' m',
    'st_area(shape)': ' m²',
    'st_perimeter(shape)': ' m',
    'st_length(shape)': ' m',
    x_coord: ' m', y_coord: ' m',
};
function getUnit(key: string): string {
    return FIELD_UNITS[key.toLowerCase()] ?? '';
}

// Contexto de estado do swipe — ratio 0..1 e se compare está ativo
// ratioRef e activeRef são mutáveis — handlers de prerender lêem .current em tempo de evento
const SwipeContext = createContext<{ ratioRef: React.MutableRefObject<number>; activeRef: React.MutableRefObject<boolean> }>({
    ratioRef: { current: 0.5 },
    activeRef: { current: false },
});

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
    type?: 'geojson' | 'raster' | 'tiles' | 'arcgis';
    url?: string;
    opacity?: number;
    downloadOnly?: boolean;
    extraDownloads?: { label: string; file: string }[];
    tileUrl?: string;
    arcgisUrl?: string;
    arcgisLayerId?: number;
    minZoom?: number;
    maxZoom?: number;
    clipToStudyArea?: boolean;
    compareOnly?: boolean;
    strokeColor?: string;
    strokeWidth?: number;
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
const getFeatureStyle = (color: string, geometryType?: string, strokeColor?: string, strokeWidth?: number): Style | Style[] => {
    const sc = strokeColor ?? color;
    const sw = strokeWidth ?? 2;
    if (geometryType === 'line') {
        return new Style({
            stroke: new Stroke({ color: sc, width: sw }),
        });
    } else if (geometryType === 'point') {
        return [
            new Style({
                image: new CircleStyle({
                    radius: 7,
                    fill: new Fill({ color: color + '55' }),
                    stroke: new Stroke({ color: sc, width: 2 }),
                }),
            }),
            new Style({
                image: new CircleStyle({
                    radius: 2.5,
                    fill: new Fill({ color: sc }),
                }),
            }),
        ];
    } else {
        return new Style({
            stroke: new Stroke({ color: sc, width: sw }),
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
    const { ratioRef: swipeRatioRef, activeRef: compareActiveRef } = useContext(SwipeContext);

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
            'min-width:240px',
            'max-width:360px',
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
                    zIndex: 20,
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
                        return getFeatureStyle(layer.color, type, layer.strokeColor, layer.strokeWidth);
                    },
                    visible,
                });

                // quando compare ativo, clipa à esquerda do swipe
                vectorLayer.on('prerender', (event: any) => {
                    if (!compareActiveRef.current) return;
                    const ctx = event.context as CanvasRenderingContext2D;
                    const mapSize = map.getSize()!;
                    const swipeXPx = mapSize[0] * swipeRatioRef.current;
                    const tl = getRenderPixel(event, [0, 0]);
                    const tr = getRenderPixel(event, [swipeXPx, 0]);
                    const br = getRenderPixel(event, [swipeXPx, mapSize[1]]);
                    const bl = getRenderPixel(event, [0, mapSize[1]]);
                    ctx.save();
                    ctx.beginPath();
                    ctx.moveTo(tl[0], tl[1]); ctx.lineTo(tr[0], tr[1]);
                    ctx.lineTo(br[0], br[1]); ctx.lineTo(bl[0], bl[1]);
                    ctx.closePath(); ctx.clip();
                });
                vectorLayer.on('postrender', (event: any) => {
                    if (!compareActiveRef.current) return;
                    (event.context as CanvasRenderingContext2D).restore();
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

        // getUnit is defined at module level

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
                        <span style="font-size:12px;font-weight:500;color:#1c1c1e;text-align:right;word-break:break-word">${formatVal(v)}${getUnit(k)}</span>
                    </div>`).join('');

                const monoMatch = (props['Name'] as string | undefined)?.match(/^AP(\d+)$/i);
                const monoNum = monoMatch ? parseInt(monoMatch[1], 10) : null;
                const monoUrl = monoNum
                    ? `${import.meta.env.BASE_URL}Produtos/Monografias/MonografiaA${String(monoNum).padStart(2, '0')}.pdf`
                    : null;
                const monoBtn = monoUrl
                    ? `<div style="display:flex;gap:6px;margin-top:8px">
                        <button id="mono-inline-btn" style="flex:1;display:flex;align-items:center;justify-content:center;gap:4px;padding:6px 0;background:rgba(234,88,12,0.08);border:1px solid rgba(234,88,12,0.25);border-radius:7px;cursor:pointer;font-size:11px;font-weight:600;color:#EA580C;letter-spacing:.02em">
                          <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M2 2h5l3 3v5H2V2Z" stroke="#EA580C" stroke-width="1.2" stroke-linejoin="round"/><path d="M7 2v3h3" stroke="#EA580C" stroke-width="1.2" stroke-linejoin="round"/><path d="M4 7h4M4 9h2" stroke="#EA580C" stroke-width="1.1" stroke-linecap="round"/></svg>
                          Ver aqui
                        </button>
                        <a href="${monoUrl}" target="_blank" rel="noopener" style="flex:1;display:flex;align-items:center;justify-content:center;gap:4px;padding:6px 0;background:rgba(59,130,246,0.08);border:1px solid rgba(59,130,246,0.25);border-radius:7px;text-decoration:none;font-size:11px;font-weight:600;color:#3b82f6;letter-spacing:.02em">
                          <svg width="11" height="11" viewBox="0 0 10 10" fill="none"><path d="M2 8L8 2M5 2h3v3" stroke="#3b82f6" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
                          Abrir PDF
                        </a>
                      </div>`
                    : '';

                card.innerHTML = `
                    <div style="height:3px;background:${layer.color};border-radius:16px 16px 0 0"></div>
                    <div style="padding:12px 14px 10px">
                        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
                            <span style="font-size:13px;font-weight:700;color:#1c1c1e;letter-spacing:-.01em">${layer.label}</span>
                            <div style="display:flex;gap:5px;align-items:center">
                                <button id="vec-expand-btn" style="background:rgba(59,130,246,0.10);border:1px solid rgba(59,130,246,0.25);border-radius:7px;cursor:pointer;padding:3px 7px;display:flex;align-items:center;gap:3px;font-size:10px;font-weight:600;color:#3b82f6;line-height:1;white-space:nowrap">
                                    <svg width="10" height="10" viewBox="0 0 10 10" fill="none"><path d="M5 1H1v8h8V5" stroke="#3b82f6" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M6 1h3v3" stroke="#3b82f6" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/><line x1="4" y1="6" x2="9" y2="1" stroke="#3b82f6" stroke-width="1.4" stroke-linecap="round"/></svg>Expandir
                                </button>
                                <button data-close="1" style="background:rgba(120,120,128,0.16);border:none;border-radius:50%;width:20px;height:20px;cursor:pointer;display:flex;align-items:center;justify-content:center;flex-shrink:0;padding:0;font-size:12px;color:#636366;line-height:1">✕</button>
                            </div>
                        </div>
                        <div style="display:flex;flex-direction:column">${rows}</div>
                        ${monoBtn}
                    </div>`;

                const lastCoord = evt.coordinate as number[];

                // Wire up inline PDF viewer
                if (monoUrl) {
                    card.querySelector('#mono-inline-btn')?.addEventListener('click', () => {
                        let lb = document.getElementById('mono-pdf-lightbox') as HTMLDivElement | null;
                        if (!lb) {
                            lb = document.createElement('div');
                            lb.id = 'mono-pdf-lightbox';
                            lb.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,0.88);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:0;backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px)';
                            document.body.appendChild(lb);
                        }
                        lb.innerHTML = `
                            <div style="width:min(96vw,900px);height:90vh;display:flex;flex-direction:column;border-radius:12px;overflow:hidden;box-shadow:0 8px 48px rgba(0,0,0,0.6)">
                                <div style="display:flex;align-items:center;justify-content:space-between;padding:8px 12px;background:#1c1c1e">
                                    <span style="font-size:13px;font-weight:600;color:#fff">${(props['Name'] as string) ?? ''} — Monografia</span>
                                    <div style="display:flex;gap:8px">
                                        <a href="${monoUrl}" target="_blank" rel="noopener" style="display:flex;align-items:center;gap:4px;padding:4px 10px;background:rgba(255,255,255,0.12);border-radius:7px;color:#fff;font-size:11px;font-weight:600;text-decoration:none;border:1px solid rgba(255,255,255,0.18)">
                                            <svg width="11" height="11" viewBox="0 0 10 10" fill="none"><path d="M2 8L8 2M5 2h3v3" stroke="#fff" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>Abrir em nova aba
                                        </a>
                                        <button id="mono-lb-close" style="display:flex;align-items:center;justify-content:center;width:28px;height:28px;background:rgba(255,255,255,0.12);border:1px solid rgba(255,255,255,0.18);border-radius:7px;color:#fff;font-size:15px;cursor:pointer">✕</button>
                                    </div>
                                </div>
                                <iframe src="${monoUrl}" style="flex:1;width:100%;border:none;background:#fff"></iframe>
                            </div>`;
                        lb.querySelector('#mono-lb-close')?.addEventListener('click', () => lb!.remove());
                        lb.addEventListener('click', (e) => { if (e.target === lb) lb!.remove(); });
                    });
                }

                card.querySelector('#vec-expand-btn')?.addEventListener('click', () => {
                    // store reopen callback so the expanded panel can reopen this popup
                    const reopenKey = `vec-${layer.id}-${Date.now()}`;
                    const mapEl = map.getTargetElement() as any;
                    if (!mapEl.__popupReopenCbs) mapEl.__popupReopenCbs = {};
                    mapEl.__popupReopenCbs[reopenKey] = () => {
                        card.style.display = 'block';
                        arrow.style.display = 'block';
                        overlay.setPosition(lastCoord);
                        map.getTargetElement().dispatchEvent(new CustomEvent('geojson-popup-open', { detail: layer.id }));
                    };
                    map.getTargetElement().dispatchEvent(new CustomEvent('map-expand-feature', {
                        detail: { label: layer.label, color: layer.color, entries: entries as [string, any][], reopenKey } satisfies ExpandedFeatureData,
                    }));
                    // close the popup directly (closeThisPopup is out of scope here)
                    overlay.setPosition(undefined);
                    card.style.display = 'none';
                    arrow.style.display = 'none';
                    selectedFeatureRef.current = null;
                    vectorLayerRef.current?.changed();
                });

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
    const { ratioRef: swipeRatioRef, activeRef: compareActiveRef } = useContext(SwipeContext);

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
        tileLayer.on('prerender', (event: any) => {
            if (!compareActiveRef.current) return;
            const ctx = event.context as CanvasRenderingContext2D;
            const mapSize = map.getSize()!;
            const swipeXPx = mapSize[0] * swipeRatioRef.current;
            const tl = getRenderPixel(event, [0, 0]);
            const tr = getRenderPixel(event, [swipeXPx, 0]);
            const br = getRenderPixel(event, [swipeXPx, mapSize[1]]);
            const bl = getRenderPixel(event, [0, mapSize[1]]);
            ctx.save();
            ctx.beginPath();
            ctx.moveTo(tl[0], tl[1]); ctx.lineTo(tr[0], tr[1]);
            ctx.lineTo(br[0], br[1]); ctx.lineTo(bl[0], bl[1]);
            ctx.closePath(); ctx.clip();
        });
        tileLayer.on('postrender', (event: any) => {
            if (!compareActiveRef.current) return;
            (event.context as CanvasRenderingContext2D).restore();
        });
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

// Camada ArcGIS REST (TileArcGISRest — dynamicLayers single layer, clipada à área de estudo)
const ArcGISLayer = ({ layer, visible, map }: { layer: LayerConfig; visible: boolean; map: OLMap | null }) => {
    const tileLayerRef = useRef<TileLayer<TileArcGISRest> | null>(null);

    useEffect(() => {
        if (!map || !layer.arcgisUrl || layer.arcgisLayerId == null) return;
        const dynamicLayers = JSON.stringify([{
            id: 0,
            source: { type: 'mapLayer', mapLayerId: layer.arcgisLayerId },
            showLabels: false,
            drawingInfo: { renderer: { type: 'simple', symbol: { type: 'esriSFS', style: 'esriSFSSolid', color: hexToRgba(layer.color, 80), outline: { type: 'esriSLS', style: 'esriSLSSolid', color: hexToRgba(layer.color, 230), width: 1.5 } } }, labelingInfo: [] },
        }]);
        const tileLayer = new TileLayer({
            source: new TileArcGISRest({ url: layer.arcgisUrl, params: { dynamicLayers } }),
            opacity: layer.opacity ?? 1,
            visible,
            zIndex: 8,
        });
        tileLayerRef.current = tileLayer;
        map.addLayer(tileLayer);
        return () => { map.removeLayer(tileLayer); tileLayer.dispose(); };
    }, [map, layer.arcgisUrl, layer.arcgisLayerId, layer.color, layer.opacity]);

    useEffect(() => { tileLayerRef.current?.setVisible(visible); }, [visible]);
    return null;
};

// helper: hex color #RRGGBB → [R, G, B, A]
function hexToRgba(hex: string, alpha: number): [number, number, number, number] {
    const h = hex.replace('#', '');
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), alpha];
}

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

// Polígono dos 4 vértices da área de estudo — [lon, lat] WGS84
const STUDY_AREA_POLYGON: [number, number][] = [
    [-49.227966, -25.455638],
    [-49.225911, -25.456465],
    [-49.226527, -25.457750],
    [-49.228627, -25.456943],
];

// Mapeamento gtm_cod_lote → arquivos de fachada em public/Produtos/Fachadas/
const FACHADAS_MAP: Record<string, string[]> = {
    '84135': ['34-84135.jpg', '34-84135-02.jpg'],
    '84136': ['35-84136.jpg'],
    '84138': ['17-84138.jpg'],
    '84139': ['18-84139.jpg'],
    '84140': ['19-84140.jpg'],
    '84141': ['20-84141.jpg'],
    '84142': ['21-84142.jpg'],
    '84143': ['22-84143.jpg'],
    '84144': ['23-84144.jpg'],
    '84145': ['24-84145.jpg', '24-84145-02.jpg'],
    '84146': ['25-84146.jpg'],
    '84147': ['26-84147.jpg', '26-84147-02.jpg', '26-84147-03.jpg', '26-84147-04.jpg'],
    '84148': ['27-84148.jpg'],
    '84149': ['28-84149.jpg'],
    '84150': ['29-84150.jpg', '29-84150-02.jpg'],
    '84151': ['30-84151.jpg'],
    '84152': ['31-84152.jpg'],
    '84153': ['32-84153.jpg'],
    '84154': ['33-84154.jpg'],
    '84155': ['16-84155.jpg', '16-84155-02.jpg', '16-84155-03.jpg', '16-84155-04.jpg', '16-84155-05.jpg'],
    '84156': ['15-84156.jpg', '15-84156-02.jpg', '15-84156-03.jpg'],
    '84159': ['02-84159.jpg'],
    '84160': ['03-84160.jpg'],
    '84161': ['04-84161.jpg'],
    '84162': ['05-84162.jpg'],
    '84163': ['06-84163.jpg'],
    '84164': ['07-84164.jpg', '07-84164-02.jpg'],
    '84165': ['08-84165.jpg'],
    '84166': ['09-84166.jpg'],
    '84167': ['10-84167.jpg'],
    '84168': ['11-84168.jpg'],
    '84169': ['12-84169.jpg'],
    '84170': ['13-84170.jpg'],
    '84171': ['14-84171.jpg'],
    '84172': ['01-84172-360924.jpg'],
    '360924': ['01-84172-360924.jpg'],
};

type LoteStatusTipo = 'unificado' | 'subdividido' | 'sem_alteracao';
interface LoteStatus { tipo: LoteStatusTipo; nota: string; alerta?: string; }
// Deriva status automaticamente a partir do FACHADAS_MAP:
//   - mesma foto em ≥2 lotes → unificado (lotes foram fundidos)
//   - >1 foto num mesmo lote → subdividido (lote foi parcelado)
//   - 1 foto única → sem alterações
const LOTE_STATUS_MAP: Record<string, LoteStatus> = (() => {
    const fileToLotes: Record<string, string[]> = {};
    for (const [cod, files] of Object.entries(FACHADAS_MAP)) {
        for (const f of files) {
            (fileToLotes[f] ??= []).push(cod);
        }
    }
    const result: Record<string, LoteStatus> = {};
    for (const [cod, files] of Object.entries(FACHADAS_MAP)) {
        const sharedWith = new Set<string>();
        for (const f of files) {
            for (const other of fileToLotes[f]) {
                if (other !== cod) sharedWith.add(other);
            }
        }
        if (sharedWith.size > 0) {
            const others = [...sharedWith].join(', ');
            result[cod] = {
                tipo: 'unificado',
                nota: `Unificado com o${sharedWith.size > 1 ? 's lotes' : ' lote'} ${others}`,
                alerta: 'Cadastro IPPUC desatualizado — lote fundido em campo',
            };
        } else if (files.length > 1) {
            result[cod] = {
                tipo: 'subdividido',
                nota: `${files.length} registros fotográficos identificados em campo`,
                alerta: 'Cadastro IPPUC pode estar desatualizado — subdivisão identificada em campo',
            };
        } else {
            result[cod] = { tipo: 'sem_alteracao', nota: 'Sem alterações detectadas em campo' };
        }
    }
    return result;
})();

// Arquivos GeoJSON locais do IPPUC e seus zIndexes
const IPPUC_FILES: Record<string, { file: string; zIndex: number }> = {
    cadastral: { file: 'ippuc_lotes.geojson', zIndex: 5 },
    arruamento: { file: 'ippuc_arruamento.geojson', zIndex: 5 },
    edificacoes: { file: 'ippuc_edificacoes.geojson', zIndex: 6 },
    piscina: { file: 'ippuc_piscina.geojson', zIndex: 6 },
    area_verde: { file: 'ippuc_area_verde.geojson', zIndex: 6 },
};

// Retorna Style OL para cada camada IPPUC (normal ou tons de vermelho)
// Para arruamento retorna função de estilo por feature (inclui nome da rua)
function buildIppucStyle(key: string, red: boolean): Style | ((feature: any) => Style | Style[]) {
    type Rgba = [number, number, number, number];
    const pal: Record<string, { fill: Rgba; stroke: Rgba; strokeW: number }> = {
        cadastral: { fill: red ? [210, 10, 0, 120] : [139, 92, 246, 120], stroke: red ? [180, 0, 0, 235] : [72, 30, 160, 230], strokeW: 1.5 },
        arruamento: { fill: red ? [0, 0, 0, 0] : [0, 0, 0, 0], stroke: red ? [255, 60, 60, 235] : [251, 191, 36, 190], strokeW: 2.5 },
        edificacoes: { fill: red ? [200, 0, 0, 120] : [210, 210, 210, 120], stroke: red ? [160, 0, 0, 245] : [160, 160, 160, 200], strokeW: 1.5 },
        piscina: { fill: red ? [255, 0, 80, 120] : [5, 154, 180, 120], stroke: red ? [220, 0, 50, 235] : [5, 154, 180, 200], strokeW: 1.5 },
        area_verde: { fill: red ? [235, 120, 0, 120] : [14, 122, 52, 120], stroke: red ? [200, 90, 0, 230] : [14, 122, 52, 195], strokeW: 1 },
    };
    if (key === 'arruamento') {
        const p = pal.arruamento;
        const strokeColor = `rgba(${p.stroke.join(',')})`;
        return (feature: any) => {
            const name: string = feature.get('gtm_nm_logradouro') ?? feature.get('nm_log_abrev') ?? '';
            return new Style({
                stroke: new Stroke({ color: strokeColor, width: p.strokeW }),
                text: name ? new OLText({
                    text: name,
                    font: '600 10px -apple-system,sans-serif',
                    placement: 'line',
                    overflow: false,
                    fill: new Fill({ color: red ? '#ff3c3c' : '#92610a' }),
                    stroke: new Stroke({ color: 'rgba(255,255,255,0.85)', width: 3 }),
                    offsetY: -4,
                }) : undefined,
            });
        };
    }
    const p = pal[key] ?? pal.edificacoes;
    return new Style({
        fill: new Fill({ color: `rgba(${p.fill.join(',')})` }),
        stroke: new Stroke({ color: `rgba(${p.stroke.join(',')})`, width: p.strokeW }),
    });
}

// Legend group definitions — two color schemes
const IPPUC_GROUPS = [
    { id: 'cadastral', label: 'Lotes', defColor: '#8B5CF6', redColor: '#DC0A00', type: 'polygon' as const },
    { id: 'arruamento', label: 'Arruamento', defColor: '#FBBF24', redColor: '#FF3C3C', type: 'line' as const },
    { id: 'edificacoes', label: 'Edificações', defColor: '#7A7A7A', type: 'polygon' as const },
    { id: 'piscina', label: 'Piscina', defColor: '#059AB4', redColor: '#FF0050', type: 'polygon' as const },
    { id: 'area_verde', label: 'Área Verde', defColor: '#0E7A34', redColor: '#F07800', type: 'polygon' as const },
] as const;

type IppucVisKey = typeof IPPUC_GROUPS[number]['id'];
type IppucVis = Record<IppucVisKey, boolean>;

// Mapping between IppucVisKey and layer ids used in layerVisibility
const IPPUC_VIS_KEY_TO_LAYER_ID: Record<IppucVisKey, string> = {
    cadastral: 'ippuc_lotes',
    arruamento: 'ippuc_arruamento',
    edificacoes: 'ippuc_edificacoes',
    piscina: 'ippuc_piscina',
    area_verde: 'ippuc_area_verde',
};

interface ExpandedLoteData {
    props: Record<string, any>;
    fachadasFiles: string[];
    status: LoteStatus;
    color: string;
    groupLabel: string;
}
interface ExpandedFeatureData {
    label: string;
    color: string;
    entries: [string, any][];
    fachadasFiles?: string[];
    status?: LoteStatus;
    ippucReopenData?: ExpandedLoteData;
    reopenKey?: string; // key into map element's __popupReopenCbs
}

const SwipeCompare = ({ map, active, panelOpen = false, layers, layerVisibility, onExpandedChange, downloadVisible, attrVisible, reportsVisible, onToggleLayer, panelWidth, onPanelWidthChange }: {
    map: OLMap | null; active: boolean; panelOpen?: boolean;
    layers?: LayerConfig[]; layerVisibility?: Record<string, boolean>;
    onExpandedChange?: (open: boolean) => void;
    downloadVisible?: boolean; attrVisible?: boolean; reportsVisible?: boolean;
    onToggleLayer?: (id: string) => void;
    panelWidth: number; onPanelWidthChange: (w: number) => void;
}) => {
    const swipeXRef = useRef(0.5);
    const [swipeX, setSwipeXState] = useState(0.5);
    const containerRef = useRef<HTMLDivElement>(null);
    const ippucLayersRef = useRef<Partial<Record<IppucVisKey, VectorLayer<VectorSource>>>>({});
    const ortoimgLayerRef = useRef<TileLayer<XYZ> | null>(null);
    const swipeCtx = useContext(SwipeContext);
    // Derive ippucVis from layerVisibility so legend and Camadas tab stay in sync
    const ippucVis = useMemo<IppucVis>(() => {
        const keys = Object.keys(IPPUC_VIS_KEY_TO_LAYER_ID) as IppucVisKey[];
        return Object.fromEntries(
            keys.map(k => [k, layerVisibility?.[IPPUC_VIS_KEY_TO_LAYER_ID[k]] ?? true])
        ) as IppucVis;
    }, [layerVisibility]);
    const ippucVisRef = useRef(ippucVis);
    ippucVisRef.current = ippucVis;
    const [ortoimgVisible, setOrtoimgVisible] = useState(true);
    useEffect(() => {
        ortoimgLayerRef.current?.setVisible(ortoimgVisible);
        map?.render();
    }, [ortoimgVisible, map]);
    const [expandedLote, setExpandedLote] = useState<ExpandedFeatureData | null>(null);
    const [expandedTab, setExpandedTab] = useState<'detalhes' | 'legenda' | 'camadas' | 'relatorios' | 'atributos'>('detalhes');
    const MIN_PANEL_WIDTH = 280;
    const panelResizingRef = useRef(false);
    const startXRef = useRef(0);
    const startWRef = useRef(panelWidth);
    const onResizeMouseDown = useCallback((e: React.MouseEvent) => {
        e.preventDefault();
        panelResizingRef.current = true;
        startXRef.current = e.clientX;
        startWRef.current = panelWidth;
        const onMove = (ev: MouseEvent) => {
            if (!panelResizingRef.current) return;
            const maxW = Math.floor(window.innerWidth * 2 / 5);
            const delta = startXRef.current - ev.clientX;
            onPanelWidthChange(Math.min(maxW, Math.max(MIN_PANEL_WIDTH, startWRef.current + delta)));
        };
        const onUp = () => {
            panelResizingRef.current = false;
            window.removeEventListener('mousemove', onMove);
            window.removeEventListener('mouseup', onUp);
        };
        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
    }, [panelWidth, onPanelWidthChange]);
    const tabBarRef = useRef<HTMLDivElement>(null);
    const [tabScroll, setTabScroll] = useState({ left: false, right: false });
    const checkTabScroll = useCallback(() => {
        const el = tabBarRef.current;
        if (!el) return;
        setTabScroll({ left: el.scrollLeft > 0, right: el.scrollLeft < el.scrollWidth - el.clientWidth - 1 });
    }, []);
    useEffect(() => {
        if (!expandedLote) return;
        const t = setTimeout(checkTabScroll, 0);
        return () => clearTimeout(t);
    }, [expandedLote, downloadVisible, reportsVisible, attrVisible, checkTabScroll]);
    useEffect(() => {
        onExpandedChange?.(expandedLote !== null);
    }, [expandedLote, onExpandedChange]);
    useEffect(() => {
        if (!map) return;
        const mapEl = map.getTargetElement();
        const handler = (e: Event) => { setExpandedLote((e as CustomEvent<ExpandedFeatureData>).detail); setExpandedTab('detalhes'); };
        mapEl.addEventListener('map-expand-feature', handler);
        return () => mapEl.removeEventListener('map-expand-feature', handler);
    }, [map]);

    const updateSwipe = useCallback((ratio: number) => {
        swipeXRef.current = ratio;
        swipeCtx.ratioRef.current = ratio;
        setSwipeXState(ratio);
        map?.render();
    }, [map, swipeCtx]);


    useEffect(() => {
        if (!map || !active) return;
        let cancelled = false;
        const loadedLayers: Partial<Record<IppucVisKey, VectorLayer<VectorSource>>> = {};

        const addRightClip = (vLayer: { on: (event: any, cb: (e: any) => void) => void }, alpha = 1) => {
            vLayer.on('prerender', (event: any) => {
                const mapSize = map.getSize()!;
                const swipeXPx = mapSize[0] * swipeXRef.current;
                const tl = getRenderPixel(event, [swipeXPx, 0]);
                const tr = getRenderPixel(event, [mapSize[0], 0]);
                const br = getRenderPixel(event, [mapSize[0], mapSize[1]]);
                const bl = getRenderPixel(event, [swipeXPx, mapSize[1]]);
                const ctx = event.context as CanvasRenderingContext2D;
                ctx.save();
                if (alpha < 1) ctx.globalAlpha = alpha;
                ctx.beginPath();
                ctx.moveTo(tl[0], tl[1]); ctx.lineTo(tr[0], tr[1]);
                ctx.lineTo(br[0], br[1]); ctx.lineTo(bl[0], bl[1]);
                ctx.closePath(); ctx.clip();
            });
            vLayer.on('postrender', (event: any) => {
                (event.context as CanvasRenderingContext2D).restore();
            });
        };

        // Clip direito do swipe + polígono da área de estudo (interseção)
        const addRightClipWithArea = (vLayer: { on: (event: any, cb: (e: any) => void) => void }) => {
            vLayer.on('prerender', (event: any) => {
                const mapSize = map.getSize()!;
                const swipeXPx = mapSize[0] * swipeXRef.current;
                const ctx = event.context as CanvasRenderingContext2D;
                ctx.save();
                // 1) clip à direita do swipe
                const tl = getRenderPixel(event, [swipeXPx, 0]);
                const tr = getRenderPixel(event, [mapSize[0], 0]);
                const br = getRenderPixel(event, [mapSize[0], mapSize[1]]);
                const bl = getRenderPixel(event, [swipeXPx, mapSize[1]]);
                ctx.beginPath();
                ctx.moveTo(tl[0], tl[1]); ctx.lineTo(tr[0], tr[1]);
                ctx.lineTo(br[0], br[1]); ctx.lineTo(bl[0], bl[1]);
                ctx.closePath(); ctx.clip();
                // 2) clip ao polígono da área de estudo (interseção com o anterior)
                const pixels = STUDY_AREA_POLYGON.map(([lon, lat]) =>
                    getRenderPixel(event, map.getPixelFromCoordinate(fromLonLat([lon, lat]))!)
                );
                ctx.beginPath();
                ctx.moveTo(pixels[0][0], pixels[0][1]);
                for (let i = 1; i < pixels.length; i++) ctx.lineTo(pixels[i][0], pixels[i][1]);
                ctx.closePath(); ctx.clip();
            });
            vLayer.on('postrender', (event: any) => {
                (event.context as CanvasRenderingContext2D).restore();
            });
        };

        (async () => {
            try {
                // Ortofoto 2019 IPPUC — lado direito do swipe
                const ortoimgLayer = new TileLayer({
                    source: new XYZ({
                        url: 'https://geocuritiba.ippuc.org.br/server/rest/services/Hosted/Ortofotos2019/MapServer/WMTS/tile/1.0.0/Hosted_Ortofotos2019/default/GoogleMapsCompatible/{z}/{y}/{x}',
                        minZoom: 16,
                        maxZoom: 23,
                        crossOrigin: 'anonymous',
                        attributions: '© IPPUC – Ortofoto 2019',
                    }),
                    opacity: 0.85,
                    zIndex: 4,
                });
                addRightClipWithArea(ortoimgLayer);
                map.addLayer(ortoimgLayer);
                ortoimgLayerRef.current = ortoimgLayer;

                const entries = Object.entries(IPPUC_FILES) as [IppucVisKey, { file: string; zIndex: number }][];
                const results = await Promise.all(entries.map(async ([key, { file, zIndex }]) => {
                    const res = await fetch(`${import.meta.env.BASE_URL}Produtos/${file}`);
                    const data = await res.json();
                    return { key, data, zIndex };
                }));
                if (cancelled) return;
                for (const { key, data, zIndex } of results) {
                    const source = new VectorSource({ features: new GeoJSON().readFeatures(data, { featureProjection: 'EPSG:3857' }) });
                    const vLayer = new VectorLayer({ source, style: buildIppucStyle(key, false), visible: ippucVisRef.current[key] ?? true, zIndex });
                    addRightClip(vLayer, 0.7);
                    map.addLayer(vLayer);
                    loadedLayers[key] = vLayer;
                }
                ippucLayersRef.current = loadedLayers;
            } catch { /* ignore */ }
        })();

        return () => {
            cancelled = true;
            if (ortoimgLayerRef.current) { map.removeLayer(ortoimgLayerRef.current); ortoimgLayerRef.current = null; }
            Object.values(loadedLayers).forEach(l => { map.removeLayer(l!); l!.dispose(); });
            ippucLayersRef.current = {};
        };
    }, [map, active]);

    // Sync visibility state → OL layer visibility
    useEffect(() => {
        (Object.keys(ippucVis) as IppucVisKey[]).forEach(k => {
            ippucLayersRef.current[k]?.setVisible(ippucVis[k]);
        });
        map?.render();
    }, [ippucVis, map]);

    // Popup para camadas IPPUC
    useEffect(() => {
        if (!map || !active) return;

        const wrapper = document.createElement('div');
        wrapper.style.cssText = 'position:relative;pointer-events:auto;filter:drop-shadow(0 8px 32px rgba(0,0,0,0.18)) drop-shadow(0 2px 8px rgba(0,0,0,0.10));';
        const card = document.createElement('div');
        card.id = 'ippuc-popup-card';
        card.style.cssText = [
            'min-width:190px', 'max-width:360px',
            'background:rgba(255,255,255,0.92)',
            'backdrop-filter:blur(28px) saturate(200%)',
            '-webkit-backdrop-filter:blur(28px) saturate(200%)',
            'border:1px solid rgba(255,255,255,0.6)',
            'border-radius:16px', 'overflow:hidden',
            `font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text',system-ui,sans-serif`,
            'display:none',
        ].join(';');
        const arrow = document.createElement('div');
        arrow.style.cssText = 'width:0;height:0;border-left:9px solid transparent;border-right:9px solid transparent;border-top:10px solid rgba(255,255,255,0.92);margin:0 auto;display:none;';
        wrapper.appendChild(card);
        wrapper.appendChild(arrow);

        const overlay = new Overlay({
            element: wrapper,
            positioning: 'bottom-center',
            offset: [0, -4],
            stopEvent: true,
        });
        map.addOverlay(overlay);

        const closePopup = () => { overlay.setPosition(undefined); card.style.display = 'none'; arrow.style.display = 'none'; };
        wrapper.addEventListener('click', (e) => { if ((e.target as HTMLElement).dataset.close) closePopup(); });
        // fecha só quando outra camada (não IPPUC) abre popup
        const onOtherPopup = (e: Event) => { if ((e as CustomEvent).detail !== 'ippuc') closePopup(); };
        map.getTargetElement().addEventListener('geojson-popup-open', onOtherPopup);

        const handleClick = (evt: any) => {
            // só do lado direito do swipe
            const mapSize = map.getSize()!;
            const swipeXPx = mapSize[0] * swipeXRef.current;
            if (evt.pixel[0] < swipeXPx) { closePopup(); return; }

            // Campos permitidos por camada (undefined = mostrar todos)
            const ALLOWED_FIELDS: Partial<Record<IppucVisKey, string[]>> = {
                edificacoes: ['x_coord', 'y_coord', 'objectid'],
                cadastral: ['gtm_cod_lote', 'x_coord', 'y_coord', 'gtm_desc_situacao', 'gtm_nm_bairro', 'st_area(shape)', 'st_perimeter(shape)', 'geo_pzp_solic'],
            };

            const ippucKeys = (Object.keys(ippucLayersRef.current) as IppucVisKey[])
                .sort((a, b) => (IPPUC_FILES[b]?.zIndex ?? 0) - (IPPUC_FILES[a]?.zIndex ?? 0));
            for (const key of ippucKeys) {
                const vLayer = ippucLayersRef.current[key];
                if (!vLayer || !vLayer.getVisible()) continue;
                const feat = map.forEachFeatureAtPixel(evt.pixel, f => f, { layerFilter: l => l === vLayer });
                if (feat) {
                    const group = IPPUC_GROUPS.find(g => g.id === key)!;
                    const color = group.defColor;
                    const props = feat.getProperties();
                    const allowed = ALLOWED_FIELDS[key];
                    const entries = (allowed
                        ? allowed.map(f => [f, props[f]] as [string, any]).filter(([, v]) => v !== null && v !== undefined && v !== '' && String(v).toLowerCase() !== 'null')
                        : Object.entries(props).filter(
                            ([k, v]) => v !== null && v !== undefined && v !== ''
                                && String(v).toLowerCase() !== 'null'
                                && !['geometry', 'layer', 'style', 'feature'].includes(k)
                        )
                    );
                    if (entries.length === 0) continue;
                    const rows = entries.map(([k, v]) => `
                        <div style="display:flex;justify-content:space-between;align-items:baseline;gap:12px;padding:5px 0;border-bottom:1px solid rgba(0,0,0,0.05)">
                            <span style="font-size:11px;font-weight:600;color:#8e8e93;text-transform:uppercase;letter-spacing:.05em;white-space:nowrap;flex-shrink:0">${k}</span>
                        <span style="font-size:12px;font-weight:500;color:#1c1c1e;text-align:right;word-break:break-word">${formatVal(v)}${getUnit(k)}</span>
                        </div>`).join('');
                    // Badge de status do lote (levantamento 2026)
                    const loteStatus = key === 'cadastral' ? (LOTE_STATUS_MAP[String(props.gtm_cod_lote ?? '')] ?? { tipo: 'sem_alteracao' as LoteStatusTipo, nota: 'Sem alterações detectadas em campo' }) : null;
                    const statusCfg: Record<LoteStatusTipo, { bg: string; border: string; color: string; icon: string; label: string }> = {
                        unificado: { bg: 'rgba(251,146,60,0.12)', border: 'rgba(251,146,60,0.4)', color: '#c2410c', icon: '⊕', label: 'Unificado' },
                        subdividido: { bg: 'rgba(99,102,241,0.10)', border: 'rgba(99,102,241,0.35)', color: '#4338ca', icon: '⊘', label: 'Subdividido' },
                        sem_alteracao: { bg: 'rgba(34,197,94,0.10)', border: 'rgba(34,197,94,0.35)', color: '#15803d', icon: '✓', label: 'Sem alterações' },
                    };
                    const statusHtml = loteStatus ? (() => {
                        const cfg = statusCfg[loteStatus.tipo];
                        const alertaHtml = loteStatus.alerta ? `
                            <div style="margin-top:6px;padding:6px 8px;border-radius:6px;background:rgba(234,179,8,0.10);border:1px solid rgba(234,179,8,0.35);display:flex;gap:6px;align-items:flex-start">
                                <span style="font-size:13px;line-height:1.2;flex-shrink:0">⚠️</span>
                                <span style="font-size:10px;font-weight:600;color:#92400e;line-height:1.35">${loteStatus.alerta}</span>
                            </div>` : '';
                        return `<div style="margin-bottom:8px;padding:6px 8px;border-radius:7px;background:${cfg.bg};border:1px solid ${cfg.border};display:flex;flex-direction:column;gap:2px">
                            <div style="display:flex;align-items:center;gap:5px">
                                <span style="font-size:12px;line-height:1;color:${cfg.color}">${cfg.icon}</span>
                                <span style="font-size:11px;font-weight:700;color:${cfg.color}">${cfg.label}</span>
                                <span style="font-size:10px;color:#6b7280;margin-left:2px">— Levantamento 2026</span>
                            </div>
                            <span style="font-size:10px;font-weight:500;color:#374151;padding-left:17px">${loteStatus.nota}</span>
                            ${alertaHtml}
                        </div>`;
                    })() : '';
                    // Galeria de fachadas para lotes
                    const fachadasFiles = key === 'cadastral' ? (FACHADAS_MAP[String(props.gtm_cod_lote ?? '')] ?? []) : [];
                    const base = import.meta.env.BASE_URL;
                    const galleryHtml = fachadasFiles.length > 0 ? (() => {
                        const thumbsHtml = fachadasFiles.length > 1
                            ? `<div id="ippuc-thumbs" style="display:flex;gap:4px;overflow-x:auto;padding-bottom:2px;margin-top:5px">
                                ${fachadasFiles.map((f, i) => `<img data-thumb="${i}" src="${base}Produtos/Fachadas/${f}" loading="lazy" style="height:44px;width:auto;border-radius:5px;object-fit:cover;border:2px solid ${i === 0 ? '#3b82f6' : 'rgba(0,0,0,0.08)'};cursor:pointer;flex-shrink:0;transition:border-color .15s" />`).join('')}
                               </div>` : '';
                        return `<div style="margin-top:8px;padding-top:8px;border-top:1px solid rgba(0,0,0,0.06)">
                            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:5px">
                                <div style="display:flex;flex-direction:column;gap:1px">
                                    <span style="font-size:10px;font-weight:700;color:#8e8e93;text-transform:uppercase;letter-spacing:.05em">Fachada${fachadasFiles.length > 1 ? 's' : ''}</span>
                                    <span style="font-size:9px;font-weight:500;color:#a1a1aa">Levantamento 2026</span>
                                </div>
                                <div style="display:flex;gap:5px;align-items:center">
                                    <button id="ippuc-fachada-fs" style="font-size:10px;font-weight:600;color:#1c1c1e;text-decoration:none;display:flex;align-items:center;gap:3px;padding:2px 6px;border-radius:5px;border:1px solid rgba(0,0,0,0.15);background:rgba(0,0,0,0.04);cursor:pointer;white-space:nowrap">
                                        <svg width="10" height="10" viewBox="0 0 10 10" fill="none" style="flex-shrink:0"><path d="M1 3.5V1h2.5M6.5 1H9v2.5M9 6.5V9H6.5M3.5 9H1V6.5" stroke="#1c1c1e" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>Tela cheia
                                    </button>
                                    <a id="ippuc-fachada-open" href="${base}Produtos/Fachadas/${fachadasFiles[0]}" target="_blank" rel="noopener" style="font-size:10px;font-weight:600;color:#3b82f6;text-decoration:none;display:flex;align-items:center;gap:3px;padding:2px 6px;border-radius:5px;border:1px solid rgba(59,130,246,0.3);background:rgba(59,130,246,0.07);white-space:nowrap">
                                        <svg width="10" height="10" viewBox="0 0 10 10" fill="none" style="flex-shrink:0"><path d="M2 8L8 2M5 2h3v3" stroke="#3b82f6" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>Abrir
                                    </a>
                                </div>
                            </div>
                            <div style="border-radius:8px;overflow:hidden;line-height:0;cursor:zoom-in">
                                <img id="ippuc-fachada-main" src="${base}Produtos/Fachadas/${fachadasFiles[0]}" style="width:100%;height:240px;object-fit:cover;display:block;border-radius:8px" />
                            </div>
                            ${thumbsHtml}
                        </div>`;
                    })() : '';
                    card.innerHTML = `
                        <div style="height:3px;background:${color};border-radius:16px 16px 0 0"></div>
                        <div style="padding:12px 14px 10px">
                            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
                                <span style="font-size:13px;font-weight:700;color:#1c1c1e;letter-spacing:-.01em">IPPUC – ${group.label}</span>
                                <div style="display:flex;gap:5px;align-items:center">
                                    <button id="ippuc-expand-btn" style="background:rgba(59,130,246,0.10);border:1px solid rgba(59,130,246,0.25);border-radius:7px;cursor:pointer;padding:3px 7px;display:flex;align-items:center;gap:3px;font-size:10px;font-weight:600;color:#3b82f6;line-height:1;white-space:nowrap">
                                        <svg width="10" height="10" viewBox="0 0 10 10" fill="none"><path d="M5 1H1v8h8V5" stroke="#3b82f6" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M6 1h3v3" stroke="#3b82f6" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/><line x1="4" y1="6" x2="9" y2="1" stroke="#3b82f6" stroke-width="1.4" stroke-linecap="round"/></svg>Expandir
                                    </button>
                                    <button data-close="1" style="background:rgba(120,120,128,0.16);border:none;border-radius:50%;width:20px;height:20px;cursor:pointer;display:flex;align-items:center;justify-content:center;flex-shrink:0;padding:0;font-size:12px;color:#636366;line-height:1">✕</button>
                                </div>
                            </div>
                            <div style="display:flex;flex-direction:column">${rows}</div>
                            ${statusHtml}
                            ${galleryHtml}
                        </div>`;
                    // Lightbox helper — creates/reuses a single overlay in document.body
                    const openLightbox = (src: string, allSrcs: string[]) => {
                        let lb = document.getElementById('ippuc-lightbox') as HTMLDivElement | null;
                        if (!lb) {
                            lb = document.createElement('div');
                            lb.id = 'ippuc-lightbox';
                            lb.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,0.88);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px)';
                            document.body.appendChild(lb);
                        }
                        let currentIdx = allSrcs.indexOf(src);
                        const renderLb = (idx: number) => {
                            currentIdx = idx;
                            const url = allSrcs[idx];
                            lb!.innerHTML = `
                                <div style="position:absolute;top:14px;right:14px;display:flex;gap:8px;z-index:1">
                                    <a href="${url}" target="_blank" rel="noopener" style="display:flex;align-items:center;gap:4px;padding:5px 10px;background:rgba(255,255,255,0.15);border-radius:8px;color:#fff;font-size:11px;font-weight:600;text-decoration:none;border:1px solid rgba(255,255,255,0.2);backdrop-filter:blur(8px)">
                                        <svg width="11" height="11" viewBox="0 0 10 10" fill="none"><path d="M2 8L8 2M5 2h3v3" stroke="#fff" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>Abrir
                                    </a>
                                    <button id="lb-close" style="display:flex;align-items:center;justify-content:center;width:30px;height:30px;background:rgba(255,255,255,0.15);border:1px solid rgba(255,255,255,0.2);border-radius:8px;color:#fff;font-size:16px;cursor:pointer;backdrop-filter:blur(8px)">✕</button>
                                </div>
                                <img src="${url}" style="max-width:92vw;max-height:88vh;object-fit:contain;border-radius:10px;box-shadow:0 8px 48px rgba(0,0,0,0.6)" />
                                ${allSrcs.length > 1 ? `
                                <div style="display:flex;gap:6px;overflow-x:auto;max-width:92vw;padding:4px 0">
                                    ${allSrcs.map((s, i) => `<img data-lb-idx="${i}" src="${s}" style="height:54px;width:auto;border-radius:6px;object-fit:cover;cursor:pointer;flex-shrink:0;border:2px solid ${i === idx ? '#3b82f6' : 'rgba(255,255,255,0.25)'};opacity:${i === idx ? 1 : 0.65};transition:all .15s" />`).join('')}
                                </div>` : ''}
                                ${allSrcs.length > 1 ? `
                                <div style="position:absolute;top:50%;left:10px;transform:translateY(-50%);display:flex;flex-direction:column">
                                    <button id="lb-prev" style="background:rgba(255,255,255,0.15);border:1px solid rgba(255,255,255,0.2);border-radius:8px;color:#fff;width:34px;height:34px;font-size:18px;cursor:pointer;display:flex;align-items:center;justify-content:center;backdrop-filter:blur(8px)">‹</button>
                                </div>
                                <div style="position:absolute;top:50%;right:10px;transform:translateY(-50%)">
                                    <button id="lb-next" style="background:rgba(255,255,255,0.15);border:1px solid rgba(255,255,255,0.2);border-radius:8px;color:#fff;width:34px;height:34px;font-size:18px;cursor:pointer;display:flex;align-items:center;justify-content:center;backdrop-filter:blur(8px)">›</button>
                                </div>` : ''}`;
                            lb!.querySelector('#lb-close')?.addEventListener('click', () => lb!.remove());
                            lb!.addEventListener('click', (e) => { if (e.target === lb) lb!.remove(); }, { once: false });
                            lb!.querySelector('#lb-prev')?.addEventListener('click', (e) => { e.stopPropagation(); renderLb((currentIdx - 1 + allSrcs.length) % allSrcs.length); });
                            lb!.querySelector('#lb-next')?.addEventListener('click', (e) => { e.stopPropagation(); renderLb((currentIdx + 1) % allSrcs.length); });
                            lb!.querySelectorAll<HTMLImageElement>('[data-lb-idx]').forEach(t => {
                                t.addEventListener('click', (e) => { e.stopPropagation(); renderLb(Number(t.dataset.lbIdx)); });
                            });
                        };
                        renderLb(currentIdx < 0 ? 0 : currentIdx);
                    };
                    // Wire up thumbnail switcher + fullscreen + click-to-lightbox
                    const mainImg = card.querySelector('#ippuc-fachada-main') as HTMLImageElement | null;
                    const openLink = card.querySelector('#ippuc-fachada-open') as HTMLAnchorElement | null;
                    const fsBtn = card.querySelector('#ippuc-fachada-fs') as HTMLButtonElement | null;
                    const allUrls = fachadasFiles.map(f => `${base}Produtos/Fachadas/${f}`);
                    let currentMainIdx = 0;
                    if (fachadasFiles.length > 1) {
                        const thumbsContainer = card.querySelector('#ippuc-thumbs');
                        thumbsContainer?.addEventListener('click', (e) => {
                            const thumb = (e.target as HTMLElement).closest('[data-thumb]') as HTMLImageElement | null;
                            if (!thumb) return;
                            currentMainIdx = Number(thumb.dataset.thumb);
                            const url = allUrls[currentMainIdx];
                            if (mainImg) mainImg.src = url;
                            if (openLink) openLink.href = url;
                            thumbsContainer.querySelectorAll<HTMLImageElement>('[data-thumb]').forEach(t => {
                                t.style.borderColor = Number(t.dataset.thumb) === currentMainIdx ? '#3b82f6' : 'rgba(0,0,0,0.08)';
                            });
                        });
                    }
                    mainImg?.addEventListener('click', () => openLightbox(allUrls[currentMainIdx], allUrls));
                    fsBtn?.addEventListener('click', () => openLightbox(allUrls[currentMainIdx], allUrls));
                    // Expand button — dispatches event so React state picks it up
                    card.querySelector('#ippuc-expand-btn')?.addEventListener('click', () => {
                        map.getTargetElement().dispatchEvent(new CustomEvent('map-expand-feature', {
                            detail: {
                                label: `IPPUC – ${group.label}${props.gtm_cod_lote ? ' ' + props.gtm_cod_lote : ''}`,
                                color,
                                entries,
                                fachadasFiles,
                                status: loteStatus ?? { tipo: 'sem_alteracao' as LoteStatusTipo, nota: 'Sem alterações detectadas em campo' },
                                ippucReopenData: { props, fachadasFiles, status: loteStatus ?? { tipo: 'sem_alteracao' as LoteStatusTipo, nota: 'Sem alterações detectadas em campo' }, color, groupLabel: group.label },
                            } satisfies ExpandedFeatureData,
                        }));
                        closePopup(); // close the floating popup when expanding
                    });
                    card.style.display = 'block';
                    arrow.style.display = 'block';
                    arrow.style.borderTopColor = color;
                    overlay.setPosition(evt.coordinate);
                    map.getTargetElement().dispatchEvent(new CustomEvent('geojson-popup-open', { detail: 'ippuc' }));
                    return;
                }
            }
            closePopup();
        };

        map.on('singleclick', handleClick);
        // Re-open popup when user clicks "Voltar ao popup" from the expanded panel
        const onReopenPopup = (e: Event) => {
            const data = (e as CustomEvent<ExpandedLoteData>).detail;
            if (!data) return;
            const group = IPPUC_GROUPS.find(g => g.label === data.groupLabel)!;
            const key = group?.id as IppucVisKey;
            const vLayer = ippucLayersRef.current[key];
            if (!vLayer) return;
            // find the feature with matching gtm_cod_lote
            const feat = vLayer.getSource()?.getFeatures().find(f => String(f.get('gtm_cod_lote')) === String(data.props.gtm_cod_lote));
            if (!feat) return;
            const geom = feat.getGeometry();
            if (!geom) return;
            // reuse the same card/overlay — just re-trigger it via a fake coord
            const extent = geom.getExtent();
            const cx = (extent[0] + extent[2]) / 2;
            const cy = (extent[1] + extent[3]) / 2;
            // dispatch a synthetic click at the feature center
            const pixel = map.getPixelFromCoordinate([cx, cy]);
            if (pixel) handleClick({ pixel, coordinate: [cx, cy] });
        };
        map.getTargetElement().addEventListener('ippuc-reopen-popup', onReopenPopup);
        return () => {
            map.un('singleclick', handleClick);
            map.removeOverlay(overlay);
            map.getTargetElement().removeEventListener('geojson-popup-open', onOtherPopup);
            map.getTargetElement().removeEventListener('ippuc-reopen-popup', onReopenPopup);
        };
    }, [map, active]);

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

    if (!active && !expandedLote) return null;

    const pct = `${swipeX * 100}%`;
    return (
        <div ref={containerRef} style={{ position: 'absolute', inset: 0, zIndex: 10, pointerEvents: 'none' }}>
            {active && <>
                {/* linha divisória */}
                <div style={{
                    position: 'absolute', top: 0, bottom: 0,
                    left: pct, transform: 'translateX(-50%)',
                    width: '2px',
                    background: 'rgba(255,255,255,0.92)',
                    boxShadow: '0 0 8px rgba(0,0,0,0.45)',
                    pointerEvents: 'none',
                }} />
                {/* rótulo lado esquerdo — meu levantamento */}
                <div style={{
                    position: 'absolute', top: 10, left: pct,
                    transform: 'translateX(calc(-100% - 10px))',
                    background: 'rgba(0,0,0,0.62)',
                    color: '#fff', borderRadius: '8px', padding: '4px 10px',
                    fontSize: '11px', fontWeight: 600, fontFamily: '-apple-system,sans-serif',
                    letterSpacing: '0.04em', whiteSpace: 'nowrap', pointerEvents: 'none',
                    boxShadow: '0 2px 8px rgba(0,0,0,0.22)',
                }}>
                    Levantamento 2026
                </div>
                {/* rótulo lado direito — IPPUC */}
                <div style={{
                    position: 'absolute', top: 10, left: pct,
                    transform: 'translateX(10px)',
                    background: 'rgba(0,0,0,0.62)',
                    color: '#fff', borderRadius: '8px', padding: '4px 10px',
                    fontSize: '11px', fontWeight: 600, fontFamily: '-apple-system,sans-serif',
                    letterSpacing: '0.04em', whiteSpace: 'nowrap', pointerEvents: 'none',
                    boxShadow: '0 2px 8px rgba(0,0,0,0.22)',
                }}>
                    IPPUC 2019
                </div>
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
                    top: panelOpen ? 335 : 76,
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
                    <div style={{ fontSize: '9px', fontWeight: 700, letterSpacing: '0.09em', color: '#8e8e93', textTransform: 'uppercase', fontFamily: '-apple-system,sans-serif', marginBottom: '6px' }}>Mapa Cadastral IPPUC</div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                        {IPPUC_GROUPS.map(g => {
                            const on = ippucVis[g.id];
                            const color = g.defColor;
                            return (
                                <div key={g.id} style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', opacity: on ? 1 : 0.42, transition: 'opacity 0.15s' }} onClick={() => onToggleLayer?.(IPPUC_VIS_KEY_TO_LAYER_ID[g.id])}>
                                    {g.type === 'line'
                                        ? <div style={{ width: '18px', height: '3px', borderRadius: '2px', background: color, flexShrink: 0 }} />
                                        : <div style={{ width: '18px', height: '14px', borderRadius: '3px', background: color + '55', border: `1.5px solid ${color}`, flexShrink: 0 }} />
                                    }
                                    <span style={{ fontSize: '11px', fontWeight: 500, color: '#1c1c1e', fontFamily: '-apple-system,sans-serif', flex: 1 }}>{g.label}</span>
                                    <button
                                        onClick={e => { e.stopPropagation(); onToggleLayer?.(IPPUC_VIS_KEY_TO_LAYER_ID[g.id]); }}
                                        style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '2px 3px', color: on ? '#3b82f6' : '#c7c7cc', fontSize: '11px', display: 'flex', alignItems: 'center', flexShrink: 0 }}
                                        title={on ? 'Ocultar camada' : 'Mostrar camada'}
                                    >
                                        <FontAwesomeIcon icon={on ? faEye : faEyeSlash} />
                                    </button>
                                </div>
                            );
                        })}
                        {/* ortofoto toggle */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', opacity: ortoimgVisible ? 1 : 0.42, transition: 'opacity 0.15s', marginTop: '2px', borderTop: '1px solid rgba(0,0,0,0.07)', paddingTop: '5px' }} onClick={() => setOrtoimgVisible(v => !v)}>
                            <svg width="18" height="14" viewBox="0 0 18 14" style={{ flexShrink: 0, borderRadius: '3px', overflow: 'hidden' }}>
                                <rect width="18" height="14" fill="#6aaa5a" />
                                <rect x="1" y="1" width="5" height="4" fill="#b0a898" />
                                <rect x="8" y="1" width="5" height="3" fill="#c4bdb2" />
                                <rect x="1" y="7" width="6" height="6" fill="#d4c9a8" />
                                <rect x="7" y="0" width="2" height="14" fill="#888070" opacity="0.7" />
                                <rect x="0" y="6" width="18" height="2" fill="#888070" opacity="0.7" />
                                <rect x="11" y="8" width="4" height="4" fill="#d97040" />
                            </svg>
                            <span style={{ fontSize: '11px', fontWeight: 500, color: '#1c1c1e', fontFamily: '-apple-system,sans-serif', flex: 1 }}>Ortofoto</span>
                            <button
                                onClick={e => { e.stopPropagation(); setOrtoimgVisible(v => !v); }}
                                style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '2px 3px', color: ortoimgVisible ? '#3b82f6' : '#c7c7cc', fontSize: '11px', display: 'flex', alignItems: 'center', flexShrink: 0 }}
                                title={ortoimgVisible ? 'Ocultar ortofoto' : 'Mostrar ortofoto'}
                            >
                                <FontAwesomeIcon icon={ortoimgVisible ? faEye : faEyeSlash} />
                            </button>
                        </div>
                    </div>
                    {onToggleLayer && (() => {
                        const allIppucOn = IPPUC_GROUPS.every(g => ippucVis[g.id]);
                        return (
                            <button onClick={() => IPPUC_GROUPS.forEach(g => { if (allIppucOn ? ippucVis[g.id] : !ippucVis[g.id]) onToggleLayer!(IPPUC_VIS_KEY_TO_LAYER_ID[g.id]); })} style={{ width: '100%', marginTop: '6px', fontSize: '9px', fontWeight: 600, color: allIppucOn ? '#ef4444' : '#3b82f6', background: allIppucOn ? 'rgba(239,68,68,0.08)' : 'rgba(59,130,246,0.08)', border: `1px solid ${allIppucOn ? 'rgba(239,68,68,0.25)' : 'rgba(59,130,246,0.25)'}`, borderRadius: '6px', padding: '4px 0', cursor: 'pointer', whiteSpace: 'nowrap' }}>
                                {allIppucOn ? 'Desativar todas' : 'Ativar todas'}
                            </button>
                        );
                    })()}

                </div>
            </>}
            {/* Painel expandido do lote */}
            {expandedLote && (() => {
                const { label: elabel, color: lc, entries: detailEntries, fachadasFiles: lf = [], status: ls, ippucReopenData } = expandedLote;
                const base = import.meta.env.BASE_URL;
                const allUrls = lf.map(f => `${base}Produtos/Fachadas/${f}`);
                const statusCfg: Record<LoteStatusTipo, { bg: string; border: string; color: string; icon: string; label: string }> = {
                    unificado: { bg: 'rgba(251,146,60,0.12)', border: 'rgba(251,146,60,0.4)', color: '#c2410c', icon: '⊕', label: 'Unificado' },
                    subdividido: { bg: 'rgba(99,102,241,0.10)', border: 'rgba(99,102,241,0.35)', color: '#4338ca', icon: '⊘', label: 'Subdividido' },
                    sem_alteracao: { bg: 'rgba(34,197,94,0.10)', border: 'rgba(34,197,94,0.35)', color: '#15803d', icon: '✓', label: 'Sem alterações' },
                };
                const scfg = ls ? statusCfg[ls.tipo] : null;
                const hasLegend = layers && layers.some(l => layerVisibility?.[l.id] !== false && !l.downloadOnly && !l.compareOnly);
                type ExpTab = 'detalhes' | 'legenda' | 'camadas' | 'relatorios' | 'atributos';
                const tabDefs: { id: ExpTab; label: string }[] = [
                    { id: 'detalhes', label: 'Detalhes' },
                    { id: 'legenda', label: 'Legenda' },
                    ...(downloadVisible ? [{ id: 'camadas' as ExpTab, label: 'Camadas' }] : []),
                    ...(reportsVisible ? [{ id: 'relatorios' as ExpTab, label: 'Relatórios' }] : []),
                    ...(attrVisible ? [{ id: 'atributos' as ExpTab, label: 'Atributos' }] : []),
                ];
                const visibleLayers = layers?.filter(l => layerVisibility?.[l.id] !== false && !l.downloadOnly && !l.compareOnly) ?? [];
                const downloadableLayers = layers ?? [];
                return (
                    <div style={{ position: 'absolute', top: 0, right: 0, bottom: 0, width: panelWidth, zIndex: 400, display: 'flex', flexDirection: 'column', background: 'rgba(255,255,255,0.97)', backdropFilter: 'blur(24px) saturate(180%)', WebkitBackdropFilter: 'blur(24px) saturate(180%)', borderLeft: '1px solid rgba(0,0,0,0.10)', boxShadow: '-4px 0 24px rgba(0,0,0,0.12)', pointerEvents: 'auto' }}>
                        {/* resize handle */}
                        <div onMouseDown={onResizeMouseDown} style={{ position: 'absolute', left: -3, top: 0, bottom: 0, width: 6, cursor: 'col-resize', zIndex: 10, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <div style={{ width: 3, height: 32, borderRadius: 99, background: 'rgba(0,0,0,0.15)' }} />
                        </div>
                        {/* header */}
                        <div style={{ padding: '12px 16px 10px', borderBottom: '1px solid rgba(0,0,0,0.08)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                <div style={{ width: 10, height: 10, borderRadius: '50%', background: lc, flexShrink: 0 }} />
                                <span style={{ fontSize: 14, fontWeight: 700, color: '#1c1c1e', fontFamily: "-apple-system,BlinkMacSystemFont,'SF Pro Text',sans-serif", letterSpacing: '-.01em' }}>{elabel}</span>
                            </div>
                            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                                {(ippucReopenData || expandedLote?.reopenKey) && <button
                                    onClick={() => {
                                        if (ippucReopenData && map) {
                                            map.getTargetElement().dispatchEvent(new CustomEvent('ippuc-reopen-popup', { detail: ippucReopenData }));
                                        } else if (expandedLote?.reopenKey && map) {
                                            const cb = (map.getTargetElement() as any).__popupReopenCbs?.[expandedLote.reopenKey];
                                            if (cb) cb();
                                        }
                                        setExpandedLote(null);
                                    }}
                                    title="Voltar ao popup"
                                    style={{ background: 'rgba(59,130,246,0.08)', border: '1px solid rgba(59,130,246,0.22)', borderRadius: 8, padding: '4px 10px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 600, color: '#3b82f6', whiteSpace: 'nowrap' }}>
                                    <svg width="11" height="11" viewBox="0 0 11 11" fill="none"><path d="M7 2H2v7h7V4" stroke="#3b82f6" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /><path d="M5 2l2-2 2 2" stroke="#3b82f6" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
                                    Popup
                                </button>}
                                <button onClick={() => setExpandedLote(null)} title="Fechar" style={{ background: 'rgba(120,120,128,0.16)', border: 'none', borderRadius: '50%', width: 24, height: 24, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, color: '#636366', flexShrink: 0 }}>✕</button>
                            </div>
                        </div>
                        {/* tabs */}
                        <div style={{ position: 'relative', borderBottom: '1px solid rgba(0,0,0,0.08)', flexShrink: 0, display: 'flex', alignItems: 'stretch' }}>
                            {tabScroll.left && <>
                                <button onClick={() => { tabBarRef.current?.scrollBy({ left: -100, behavior: 'smooth' }); }} style={{ flexShrink: 0, width: 26, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'none', border: 'none', borderBottom: '2px solid transparent', cursor: 'pointer', color: '#8e8e93', fontSize: 16, lineHeight: 1, zIndex: 2 }}>‹</button>
                                <div style={{ position: 'absolute', left: 26, top: 0, bottom: 1, width: 36, background: 'linear-gradient(to right, rgba(255,255,255,0.97) 20%, transparent)', pointerEvents: 'none', zIndex: 1 }} />
                            </>}
                            <div ref={tabBarRef} style={{ flex: 1, display: 'flex', overflowX: 'hidden' }} onScroll={checkTabScroll}>
                                {tabDefs.map(tab => (
                                    <button key={tab.id} onClick={() => setExpandedTab(tab.id)} style={{ flexShrink: 0, padding: '8px 14px', fontSize: 12, fontWeight: 600, color: expandedTab === tab.id ? '#3b82f6' : '#8e8e93', background: 'none', border: 'none', borderBottom: expandedTab === tab.id ? '2px solid #3b82f6' : '2px solid transparent', cursor: 'pointer', whiteSpace: 'nowrap', fontFamily: "-apple-system,BlinkMacSystemFont,'SF Pro Text',sans-serif" }}>
                                        {tab.label}
                                    </button>
                                ))}
                            </div>
                            {tabScroll.right && <>
                                <div style={{ position: 'absolute', right: 26, top: 0, bottom: 1, width: 36, background: 'linear-gradient(to left, rgba(255,255,255,0.97) 20%, transparent)', pointerEvents: 'none', zIndex: 1 }} />
                                <button onClick={() => { tabBarRef.current?.scrollBy({ left: 100, behavior: 'smooth' }); }} style={{ flexShrink: 0, width: 26, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'none', border: 'none', borderBottom: '2px solid transparent', cursor: 'pointer', color: '#8e8e93', fontSize: 16, lineHeight: 1, zIndex: 2 }}>›</button>
                            </>}
                        </div>
                        {/* content */}
                        <div style={expandedTab === 'atributos' ? { flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' } : { flex: 1, overflowY: 'auto', padding: '14px 16px' }}>
                            {expandedTab === 'detalhes' && (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                                    {/* status badge — IPPUC only */}
                                    {ls && scfg && <div style={{ padding: '8px 10px', borderRadius: 8, background: scfg.bg, border: `1px solid ${scfg.border}`, display: 'flex', flexDirection: 'column', gap: 4 }}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                            <span style={{ fontSize: 14, color: scfg.color }}>{scfg.icon}</span>
                                            <span style={{ fontSize: 12, fontWeight: 700, color: scfg.color }}>{scfg.label}</span>
                                            <span style={{ fontSize: 11, color: '#6b7280', marginLeft: 2 }}>— Levantamento 2026</span>
                                        </div>
                                        <span style={{ fontSize: 11, fontWeight: 500, color: '#374151', paddingLeft: 20 }}>{ls.nota}</span>
                                        {ls.alerta && <div style={{ marginTop: 4, padding: '5px 8px', borderRadius: 6, background: 'rgba(234,179,8,0.10)', border: '1px solid rgba(234,179,8,0.35)', display: 'flex', gap: 6, alignItems: 'flex-start' }}>
                                            <span style={{ fontSize: 13, flexShrink: 0 }}>⚠️</span>
                                            <span style={{ fontSize: 10, fontWeight: 600, color: '#92400e', lineHeight: 1.35 }}>{ls.alerta}</span>
                                        </div>}
                                    </div>}
                                    {/* atributos */}
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
                                        {detailEntries.map(([k, v]) => (
                                            <div key={k} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, padding: '6px 0', borderBottom: '1px solid rgba(0,0,0,0.05)' }}>
                                                <span style={{ fontSize: 11, fontWeight: 600, color: '#8e8e93', textTransform: 'uppercase', letterSpacing: '.05em', whiteSpace: 'nowrap', flexShrink: 0 }}>{k}</span>
                                                <span style={{ fontSize: 12, fontWeight: 500, color: '#1c1c1e', textAlign: 'right', wordBreak: 'break-word' }}>{formatVal(v)}{getUnit(k)}</span>
                                            </div>
                                        ))}
                                    </div>
                                    {/* fachadas */}
                                    {lf.length > 0 && (
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                                <div><span style={{ fontSize: 11, fontWeight: 700, color: '#8e8e93', textTransform: 'uppercase', letterSpacing: '.05em' }}>Fachada{lf.length > 1 ? 's' : ''}</span><span style={{ fontSize: 10, color: '#a1a1aa', marginLeft: 6 }}>Levantamento 2026</span></div>
                                                <a href={allUrls[0]} target="_blank" rel="noopener" style={{ fontSize: 10, fontWeight: 600, color: '#3b82f6', textDecoration: 'none', padding: '2px 8px', borderRadius: 5, border: '1px solid rgba(59,130,246,0.3)', background: 'rgba(59,130,246,0.07)' }}>Abrir</a>
                                            </div>
                                            {lf.length > 1 ? (
                                                <>
                                                    <img id="exp-main-img" src={allUrls[0]} style={{ width: '100%', height: 'auto', maxHeight: 420, objectFit: 'contain', background: 'rgba(0,0,0,0.04)', borderRadius: 10, border: '1px solid rgba(0,0,0,0.08)', cursor: 'zoom-in', display: 'block' }} onClick={() => { const lb = document.getElementById('ippuc-lightbox') as any; lb?.remove(); const url = (document.getElementById('exp-main-img') as HTMLImageElement)?.src ?? allUrls[0]; const ev = new CustomEvent('ippuc-lb-open', { detail: { src: url, all: allUrls } }); document.body.dispatchEvent(ev); }} />
                                                    <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 2 }}>
                                                        {allUrls.map((u, i) => (
                                                            <img key={i} src={u} style={{ height: 56, width: 'auto', borderRadius: 6, objectFit: 'cover', cursor: 'pointer', flexShrink: 0, border: `2px solid ${i === 0 ? '#3b82f6' : 'rgba(0,0,0,0.08)'}` }}
                                                                onClick={_e => {
                                                                    const mainEl = document.getElementById('exp-main-img') as HTMLImageElement | null;
                                                                    if (mainEl) mainEl.src = u;
                                                                    const openEl = document.querySelector<HTMLAnchorElement>('#exp-open-link');
                                                                    if (openEl) openEl.href = u;
                                                                    document.querySelectorAll<HTMLImageElement>('[data-exp-thumb]').forEach((t, j) => { t.style.borderColor = j === i ? '#3b82f6' : 'rgba(0,0,0,0.08)'; });
                                                                }}
                                                                data-exp-thumb={String(i)}
                                                            />
                                                        ))}
                                                    </div>
                                                </>
                                            ) : (
                                                <img src={allUrls[0]} style={{ width: '100%', height: 'auto', maxHeight: 420, objectFit: 'contain', background: 'rgba(0,0,0,0.04)', borderRadius: 10, border: '1px solid rgba(0,0,0,0.08)', cursor: 'zoom-in', display: 'block' }} />
                                            )}
                                        </div>
                                    )
                                    }
                                </div>
                            )}
                            {expandedTab === 'legenda' && (
                                <div style={{ display: 'flex', flexDirection: 'column' }}>
                                    {hasLegend && <LegendContent layers={visibleLayers} allLayers={(layers ?? []).filter(l => !l.downloadOnly && !l.compareOnly)} layerVisibility={layerVisibility} onToggleLayer={onToggleLayer} onSetLayersVisible={(ids, _vis) => ids.forEach(id => onToggleLayer?.(id))} compareActive={active} />}
                                    {hasLegend && <div style={{ margin: '6px 14px', borderTop: '1px solid rgba(0,0,0,0.08)' }} />}
                                    <div style={{ padding: '4px 14px 8px' }}>
                                        <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.09em', color: '#8e8e93', textTransform: 'uppercase', fontFamily: '-apple-system,sans-serif', marginBottom: 8 }}>Mapa Cadastral IPPUC</div>
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                                            {IPPUC_GROUPS.map(g => (
                                                <div key={g.id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                                    {g.type === 'line'
                                                        ? <div style={{ width: 18, height: 3, borderRadius: 2, background: g.defColor, flexShrink: 0 }} />
                                                        : <div style={{ width: 18, height: 14, borderRadius: 3, background: g.defColor + '55', border: `1.5px solid ${g.defColor}`, flexShrink: 0 }} />}
                                                    <span style={{ fontSize: 12, fontWeight: 500, color: '#1c1c1e', fontFamily: "-apple-system,BlinkMacSystemFont,'SF Pro Text',sans-serif" }}>{g.label}</span>
                                                </div>
                                            ))}
                                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                                <svg width="18" height="14" viewBox="0 0 18 14" style={{ flexShrink: 0, borderRadius: 3, overflow: 'hidden' }}>
                                                    <rect width="18" height="14" fill="#6aaa5a" /><rect x="1" y="1" width="5" height="4" fill="#b0a898" /><rect x="8" y="1" width="5" height="3" fill="#c4bdb2" /><rect x="1" y="7" width="6" height="6" fill="#d4c9a8" /><rect x="7" y="0" width="2" height="14" fill="#888070" opacity={0.7} /><rect x="0" y="6" width="18" height="2" fill="#888070" opacity={0.7} /><rect x="11" y="8" width="4" height="4" fill="#d97040" />
                                                </svg>
                                                <span style={{ fontSize: 12, fontWeight: 500, color: '#1c1c1e', fontFamily: "-apple-system,BlinkMacSystemFont,'SF Pro Text',sans-serif" }}>Ortofoto</span>
                                            </div>
                                        </div>
                                        {onToggleLayer && (() => {
                                            const allIppucOn = IPPUC_GROUPS.every(g => ippucVis[g.id]);
                                            return (
                                                <button onClick={() => IPPUC_GROUPS.forEach(g => { if (allIppucOn ? ippucVis[g.id] : !ippucVis[g.id]) onToggleLayer!(IPPUC_VIS_KEY_TO_LAYER_ID[g.id]); })} style={{ width: '100%', marginTop: '8px', fontSize: '10px', fontWeight: 600, color: allIppucOn ? '#ef4444' : '#3b82f6', background: allIppucOn ? 'rgba(239,68,68,0.08)' : 'rgba(59,130,246,0.08)', border: `1px solid ${allIppucOn ? 'rgba(239,68,68,0.25)' : 'rgba(59,130,246,0.25)'}`, borderRadius: '7px', padding: '5px 0', cursor: 'pointer', whiteSpace: 'nowrap' }}>
                                                    {allIppucOn ? 'Desativar todas' : 'Ativar todas'}
                                                </button>
                                            );
                                        })()}
                                    </div>
                                </div>
                            )}
                            {expandedTab === 'camadas' && <DownloadContent layers={downloadableLayers} layerVisibility={layerVisibility} onToggleLayer={onToggleLayer} />}
                            {expandedTab === 'relatorios' && <ReportsContent />}
                            {expandedTab === 'atributos' && <AttrContent layers={downloadableLayers} stretch />}
                        </div>
                    </div>
                );
            })()}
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
    onSetLayersVisible?: (ids: string[], visible: boolean) => void;
    sidebarOpen?: boolean;
    footerHidden?: boolean;
    compareMode?: boolean;
    onExpandedPanelWidth?: (w: number) => void;
}

const Map = ({ baseLayer, layers, layerVisibility, legendVisible = true, downloadVisible = false, attrVisible = false, reportsVisible = false, onToggleLayer, onSetLayersVisible, sidebarOpen = false, footerHidden = true, compareMode = false, onExpandedPanelWidth }: MapProps) => {
    const mapRef = useRef<HTMLDivElement>(null);
    const olMapRef = useRef<OLMap | null>(null);
    const [olMap, setOlMap] = useState<OLMap | null>(null);

    // Refs compartilhados via Provider — atualizados sincronamente durante o render
    const swipeRatioRef = useRef(0.5);
    const swipeActiveRef = useRef(compareMode);
    swipeActiveRef.current = compareMode; // atualiza antes de qualquer render do OL
    const swipeCtxValue = useMemo(() => ({ ratioRef: swipeRatioRef, activeRef: swipeActiveRef }), []);
    const [rasterLoading, setRasterLoading] = useState<string | null>(null);
    const [cursorCoords, setCursorCoords] = useState<{ lat: number; lng: number } | null>(null);
    const [coordsCollapsed, setCoordsCollapsed] = useState(false);
    const [swipeExpanded, setSwipeExpanded] = useState(false);
    const [panelWidth, setPanelWidth] = useState(380);
    useEffect(() => {
        onExpandedPanelWidth?.(swipeExpanded ? Math.max(0, panelWidth - 380) : 0);
    }, [swipeExpanded, panelWidth, onExpandedPanelWidth]);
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
        <SwipeContext.Provider value={swipeCtxValue}>
            <div className={`relative h-full w-full${isMobile && !footerHidden ? ' has-footer' : ''}`}>
                <div ref={mapRef} style={{ height: '100%', width: '100%' }} className="z-0" />

                <BaseLayerController baseLayer={baseLayer} map={olMap} />
                <ScaleControlComponent map={olMap} isMobile={isMobile} footerHidden={footerHidden} hidden={sidebarOpen} />
                <DrawingToolbar map={olMap} hidden={sidebarOpen} />
                {!isMobile && <CoordsListener map={olMap} onMove={handleCoordsMove} onOut={handleCoordsOut} />}

                {layers.filter(l => !l.downloadOnly && (!l.compareOnly || !compareMode)).map(layer => (
                    layer.type === 'tiles'
                        ? <TileLayerComp key={layer.id} layer={layer} visible={layerVisibility[layer.id] ?? true} map={olMap} />
                        : layer.type === 'raster'
                            ? <GeoTIFFLayer key={layer.id} layer={layer} visible={layerVisibility[layer.id] ?? true} map={olMap} onLoadingChange={setRasterLoading} />
                            : layer.type === 'arcgis'
                                ? <ArcGISLayer key={layer.id} layer={layer} visible={layerVisibility[layer.id] ?? true} map={olMap} />
                                : <GeoJSONLayer key={layer.id} layer={layer} visible={layerVisibility[layer.id] ?? true} map={olMap} />
                ))}

                <SwipeCompare map={olMap} active={compareMode} panelOpen={!isMobile && (legendVisible || downloadVisible || attrVisible || reportsVisible)} layers={layers} layerVisibility={layerVisibility} onExpandedChange={setSwipeExpanded} downloadVisible={downloadVisible} attrVisible={attrVisible} reportsVisible={reportsVisible} onToggleLayer={onToggleLayer} panelWidth={panelWidth} onPanelWidthChange={setPanelWidth} />

                {!isMobile && <CoordsPanel coords={cursorCoords} collapsed={coordsCollapsed} onToggle={() => setCoordsCollapsed(c => !c)} hidden={sidebarOpen || swipeExpanded} />}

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
                    ? <MapPanelSheet layers={layers} layerVisibility={layerVisibility} onToggleLayer={onToggleLayer} onSetLayersVisible={onSetLayersVisible} legendVisible={!!legendVisible} downloadVisible={!!downloadVisible} attrVisible={!!attrVisible} reportsVisible={!!reportsVisible} compareActive={compareMode} />
                    : !swipeExpanded && (legendVisible || downloadVisible || attrVisible || reportsVisible) && <MapPanel layers={layers} layerVisibility={layerVisibility} onToggleLayer={onToggleLayer} onSetLayersVisible={onSetLayersVisible} legendVisible={!!legendVisible} downloadVisible={!!downloadVisible} attrVisible={!!attrVisible} reportsVisible={!!reportsVisible} compareActive={compareMode} />
                }

                <div
                    style={{
                        position: 'absolute', bottom: 0, right: swipeExpanded ? panelWidth : 0, zIndex: 1000,
                        transition: 'right 0.25s ease',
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
        </SwipeContext.Provider>
    );
};

export default Map;