import { useState } from 'react';
import Header from '../components/Header';
import Footer from '../components/Footer';
import type { LayerDockItem } from '../components/Footer';
import Sidebar from '../components/Sidebar';
import Map from '../components/Map';
import {
  faRoute,
  faRoad,
  faDrawPolygon,
  faBuilding,
  faWater,
  faTree,
  faPanorama,
} from '../utils/Icons';

const LAYERS: LayerDockItem[] = [
  // Novos arquivos (ativos)
  { id: 'lotes', label: 'Lotes', file: 'lotes.geojson', color: '#8B5CF6', geometryType: 'polygon', icon: faDrawPolygon },
  { id: 'edificacao', label: 'Edificação', file: 'edificacao.geojson', color: '#3B82F6', geometryType: 'polygon', icon: faBuilding },
  { id: 'eixo_rua', label: 'Eixo de Rua', file: 'eixo da rua.geojson', color: '#F59E0B', geometryType: 'line', icon: faRoad },
  // Camadas antigas (desativadas por padrão)
  { id: 'trecho_logradouro', label: 'Trecho Logradouro', file: 'trecho_logradouro.geojson', color: '#F59E0B', geometryType: 'line', icon: faRoute },
  { id: 'logradouro', label: 'Logradouro', file: 'logradouro.geojson', color: '#EF4444', geometryType: 'line', icon: faRoad },
  { id: 'lote_cadastral', label: 'Lote Cadastral', file: 'lote_cadastral.geojson', color: '#8B5CF6', geometryType: 'polygon', icon: faDrawPolygon },
  { id: 'piscina', label: 'Piscina', file: 'piscina.geojson', color: '#06B6D4', geometryType: 'polygon', icon: faWater },
  { id: 'area_verde', label: 'Área Verde', file: 'area_verde.geojson', color: '#10B981', geometryType: 'polygon', icon: faTree },
  { id: 'ortoimagem', label: 'Ortoimagem', file: 'ortoimagem.geojson', color: '#F97316', geometryType: 'polygon', icon: faPanorama },
  {
    id: 'ortofoto',
    label: 'Ortofoto',
    file: '',
    type: 'raster' as const,
    // Dev: proxy local (evita CORS do GitHub Releases)
    // Prod: corsproxy.io para seguir redirect com CORS
    url: import.meta.env.DEV
      ? '/ortofoto-proxy'
      : 'https://corsproxy.io/?url=' + encodeURIComponent('https://github.com/gloriadeitos/ufpr-webgis-multicad/releases/download/ortofoto/ORTOFOTO.tif'),
    opacity: 0.85,
    color: '#F97316',
    icon: faPanorama,
  },
];

const DEFAULT_VISIBLE = new Set(['lotes', 'edificacao', 'eixo_rua', 'ortofoto']);

const Home = () => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [mapGalleryOpen, setMapGalleryOpen] = useState(false);
  const [baseLayer, setBaseLayer] = useState('dark');
  const [layerVisibility, setLayerVisibility] = useState<Record<string, boolean>>(
    Object.fromEntries(LAYERS.map(l => [l.id, DEFAULT_VISIBLE.has(l.id)]))
  );

  const handleToggleLayer = (id: string) => {
    setLayerVisibility(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const handleDownloadLayer = (id: string) => {
    const layer = LAYERS.find(l => l.id === id);
    if (!layer) return;
    const link = document.createElement('a');
    const href = layer.file
      ? `${import.meta.env.BASE_URL}Produtos/${layer.file}`
      : (layer.url ?? '');
    if (!href) return;
    link.href = href;
    link.download = layer.file || layer.label;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="flex flex-col h-screen">
      <Header
        baseLayer={baseLayer}
        onBaseLayerChange={setBaseLayer}
        onToggleSidebar={() => setSidebarOpen(!sidebarOpen)}
        mapGalleryOpen={mapGalleryOpen}
        onMapGalleryToggle={() => setMapGalleryOpen(!mapGalleryOpen)}
      />

      <div className="flex flex-1 relative overflow-hidden">
        <Sidebar
          isOpen={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
        />

        <main className="flex-1 w-full">
          <div className="h-full w-full">
            <Map
              baseLayer={baseLayer}
              layers={LAYERS}
              layerVisibility={layerVisibility}
            />
          </div>
        </main>
      </div>

      <Footer
        layers={LAYERS}
        layerVisibility={layerVisibility}
        onToggleLayer={handleToggleLayer}
        onDownloadLayer={handleDownloadLayer}
      />
    </div>
  );
};

export default Home;