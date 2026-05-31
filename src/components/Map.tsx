import { useEffect } from 'react';
import { MapContainer, useMap } from 'react-leaflet';
import L, { Layer } from 'leaflet';
import 'leaflet/dist/leaflet.css';

// Corrige ícones padrão do Leaflet (solução padrão para Vite + Leaflet)
// @ ts-ignore - Problema conhecido do Leaflet com Vite

delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
    iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon-2x.png',
    iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon.png',
    shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png',
});

// Interface para estender as opções do polígono com id
interface PolygonOptions extends L.PolylineOptions {
    id?: string;
}

// Interface para polígono com options personalizadas
interface PolygonWithOptions extends L.Polygon {
    options: PolygonOptions;
}

// Controller para trocar mapa base
const BaseLayerController = ({ baseLayer }: { baseLayer: string }) => {
    const map = useMap();

    useEffect(() => {
        // Remove todas as camadas base existentes (TileLayer)
        map.eachLayer((layer: Layer) => {
            if (layer instanceof L.TileLayer) {
                map.removeLayer(layer);
            }
        });

        // Configurações de zoom para cada mapa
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

        // Adiciona a nova camada base
        let tileUrl = '';
        let attribution = '';

        if (baseLayer === 'osm') {
            tileUrl = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
            attribution = '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
        } else if (baseLayer === 'satellite') {
            tileUrl = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
            attribution = '© Esri, Maxar, Earthstar Geographics';
        } else if (baseLayer === 'topo') {
            tileUrl = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}';
            attribution = '© Esri, USGS, NOAA';
        } else if (baseLayer === 'streets') {
            tileUrl = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}';
            attribution = '© Esri, HERE, Garmin, FAO, NOAA, USGS';
        } else if (baseLayer === 'dark') {
            tileUrl = 'https://basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png';
            attribution = '© <a href="https://carto.com/">CartoDB</a> © OpenStreetMap contributors';
        } else if (baseLayer === 'light') {
            tileUrl = 'https://basemaps.cartocdn.com/light_all/{z}/{x}/{y}.png';
            attribution = '© <a href="https://carto.com/">CartoDB</a> © OpenStreetMap contributors';
        } else if (baseLayer === 'terrain') {
            tileUrl = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Terrain_Base/MapServer/tile/{z}/{y}/{x}';
            attribution = '© Esri, USGS, NOAA';
        } else if (baseLayer === 'natgeo') {
            tileUrl = 'https://server.arcgisonline.com/ArcGIS/rest/services/NatGeo_World_Map/MapServer/tile/{z}/{y}/{x}';
            attribution = '© National Geographic, Esri, DeLorme, NAVTEQ, UNEP-WCMC, USGS, NASA, ESA, METI, NRCAN, GEBCO, NOAA, iPC';
        }

        if (tileUrl) {
            // Aplicar limites de zoom do mapa
            const limits = zoomLimits[baseLayer] || { minZoom: 0, maxZoom: 19 };
            map.setMinZoom(limits.minZoom);
            map.setMaxZoom(limits.maxZoom);

            L.tileLayer(tileUrl, {
                attribution,
                minZoom: limits.minZoom,
                maxZoom: limits.maxZoom,
            }).addTo(map);

            // Se o zoom atual está fora dos limites, ajusta para dentro
            if (map.getZoom() < limits.minZoom) {
                map.setZoom(limits.minZoom);
            } else if (map.getZoom() > limits.maxZoom) {
                map.setZoom(limits.maxZoom);
            }
        }
    }, [baseLayer, map]);

    return null;
};

// Controller para camadas vetoriais
const VectorLayer = ({ name, visible }: { name: string; visible: boolean }) => {
    const map = useMap();

    useEffect(() => {
        const layerId = `vector-${name}`;

        // Procura se a camada já existe
        let existingLayer: Layer | null = null;
        map.eachLayer((layer: Layer) => {
            if (layer instanceof L.Polygon) {
                const polygonLayer = layer as PolygonWithOptions;
                if (polygonLayer.options?.id === layerId) {
                    existingLayer = layer;
                }
            }
        });

        if (existingLayer) {
            if (visible && !map.hasLayer(existingLayer)) {
                existingLayer.addTo(map);
            } else if (!visible && map.hasLayer(existingLayer)) {
                map.removeLayer(existingLayer);
            }
            return;
        }

        // Cria nova camada se estiver visível
        if (visible) {
            let latlngs: [number, number][] = [];
            let color = '';
            let popupText = '';

            switch (name) {
                case 'parcelas':
                    latlngs = [[-25.44, -49.28], [-25.44, -49.27], [-25.43, -49.27], [-25.43, -49.28]];
                    color = 'red';
                    popupText = 'Parcelas cadastrais - Exemplo CTM';
                    break;
                case 'edificacoes':
                    latlngs = [[-25.435, -49.275], [-25.435, -49.273], [-25.433, -49.273]];
                    color = 'blue';
                    popupText = 'Edificações - Exemplo CTM';
                    break;
                case 'vegetacao':
                    latlngs = [[-25.445, -49.285], [-25.445, -49.282], [-25.442, -49.282]];
                    color = 'green';
                    popupText = 'Vegetação - Exemplo CTM';
                    break;
                case 'hidrografia':
                    latlngs = [[-25.44, -49.29], [-25.438, -49.288], [-25.435, -49.285]];
                    color = 'cyan';
                    popupText = 'Hidrografia - Exemplo CTM';
                    break;
            }

            const polygon = L.polygon(latlngs, {
                color: color,
                weight: 2,
                fillOpacity: 0.3,
                id: layerId
            } as PolygonOptions);

            polygon.bindPopup(popupText);
            polygon.addTo(map);
        }
    }, [name, visible, map]);

    return null;
};

// Props do componente Map
interface MapProps {
    baseLayer: string;
    vectorVisibility: {
        parcelas: boolean;
        edificacoes: boolean;
        vegetacao: boolean;
        hidrografia: boolean;
    };
}

const Map = ({ baseLayer, vectorVisibility }: MapProps) => {
    return (
        <MapContainer
            center={[-25.4284, -49.2733]}
            zoom={13}
            style={{ height: '100%', width: '100%' }}
            className="z-0"
        >
            <BaseLayerController baseLayer={baseLayer} />

            {vectorVisibility.parcelas && <VectorLayer name="parcelas" visible={true} />}
            {vectorVisibility.edificacoes && <VectorLayer name="edificacoes" visible={true} />}
            {vectorVisibility.vegetacao && <VectorLayer name="vegetacao" visible={true} />}
            {vectorVisibility.hidrografia && <VectorLayer name="hidrografia" visible={true} />}
        </MapContainer>
    );
};

export default Map;