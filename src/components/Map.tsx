import { useEffect, useRef } from 'react';
import { MapContainer, useMap } from 'react-leaflet';
import L, { Layer } from 'leaflet';
import proj4 from 'proj4';
import '@geoman-io/leaflet-geoman-free';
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
}

// Controller para trocar mapa base
const BaseLayerController = ({ baseLayer }: { baseLayer: string }) => {
    const map = useMap();

    useEffect(() => {
        map.eachLayer((layer: Layer) => {
            if (layer instanceof L.TileLayer) map.removeLayer(layer);
        });

        const zoomLimits: Record<string, { minZoom: number; maxZoom: number }> = {
            osm: { minZoom: 1, maxZoom: 19 },
            satellite: { minZoom: 0, maxZoom: 19 },
            topo: { minZoom: 1, maxZoom: 19 },
            streets: { minZoom: 1, maxZoom: 19 },
            dark: { minZoom: 0, maxZoom: 19 },
            light: { minZoom: 0, maxZoom: 19 },
            terrain: { minZoom: 3, maxZoom: 19 },
            natgeo: { minZoom: 3, maxZoom: 19 },
        };

        const configs: Record<string, { url: string; attribution: string }> = {
            osm: {
                url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
                attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
            },
            satellite: {
                url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
                attribution: '© Esri, Maxar, Earthstar Geographics',
            },
            topo: {
                url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
                attribution: '© Esri, USGS, NOAA',
            },
            streets: {
                url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
                attribution: '© Esri, HERE, Garmin, FAO, NOAA, USGS',
            },
            dark: {
                url: 'https://basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png',
                attribution: '© <a href="https://carto.com/">CartoDB</a> © OpenStreetMap contributors',
            },
            light: {
                url: 'https://basemaps.cartocdn.com/light_all/{z}/{x}/{y}.png',
                attribution: '© <a href="https://carto.com/">CartoDB</a> © OpenStreetMap contributors',
            },
            terrain: {
                url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Terrain_Base/MapServer/tile/{z}/{y}/{x}',
                attribution: '© Esri, USGS, NOAA',
            },
            natgeo: {
                url: 'https://server.arcgisonline.com/ArcGIS/rest/services/NatGeo_World_Map/MapServer/tile/{z}/{y}/{x}',
                attribution: '© National Geographic, Esri, DeLorme, NAVTEQ, UNEP-WCMC, USGS, NASA, ESA, METI, NRCAN, GEBCO, NOAA, iPC',
            },
        };

        const cfg = configs[baseLayer];
        if (cfg) {
            const limits = zoomLimits[baseLayer] ?? { minZoom: 0, maxZoom: 19 };
            map.setMinZoom(limits.minZoom);
            map.setMaxZoom(limits.maxZoom);
            L.tileLayer(cfg.url, { attribution: cfg.attribution, ...limits }).addTo(map);
            const z = map.getZoom();
            if (z < limits.minZoom) map.setZoom(limits.minZoom);
            else if (z > limits.maxZoom) map.setZoom(limits.maxZoom);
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

        fetch(`/Produtos/${layer.file}`)
            .then(r => { if (!r.ok) throw new Error('not found'); return r.json(); })
            .then(data => {
                if (cancelled) return;
                const reprojected = reprojectGeoJSON(data);
                const geoLayer = L.geoJSON(reprojected, {
                    style: { color: layer.color, weight: 2, fillOpacity: 0.3, fillColor: layer.color },
                    onEachFeature: (feature, l) => {
                        if (feature.properties && Object.keys(feature.properties).length > 0) {
                            const html = Object.entries(feature.properties)
                                .map(([k, v]) => `<b>${k}</b>: ${v}`)
                                .join('<br>');
                            l.bindPopup(`<div class="text-sm">${html}</div>`);
                        }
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
                'margin-bottom:6px',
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
        const ctrl = new L.Control({ position: 'topright' });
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

const Map = ({ baseLayer, layers, layerVisibility }: MapProps) => {
    return (
        <MapContainer
            center={[-25.4284, -49.2733]}
            zoom={13}
            style={{ height: '100%', width: '100%' }}
            className="z-0"
            zoomControl={false}
        >
            <BaseLayerController baseLayer={baseLayer} />
            {layers.map(layer => (
                <GeoJSONLayer
                    key={layer.id}
                    layer={layer}
                    visible={layerVisibility[layer.id] ?? true}
                />
            ))}
            <ScaleControl />
            <GeomanControls />
            <CoordsDisplay />
            <NorthArrow />
            <ZoomControl />
        </MapContainer>
    );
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