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
  faSatellite,
} from '../utils/Icons';

const LAYERS: LayerDockItem[] = [
  { id: 'trecho_logradouro', label: 'Trecho Logradouro', file: 'trecho_logradouro.geojson', color: '#F59E0B', icon: faRoute },
  { id: 'logradouro', label: 'Logradouro', file: 'logradouro.geojson', color: '#EF4444', icon: faRoad },
  { id: 'lote_cadastral', label: 'Lote Cadastral', file: 'lote_cadastral.geojson', color: '#8B5CF6', icon: faDrawPolygon },
  { id: 'edificacao', label: 'Edificação', file: 'edificacao.geojson', color: '#3B82F6', icon: faBuilding },
  { id: 'piscina', label: 'Piscina', file: 'piscina.geojson', color: '#06B6D4', icon: faWater },
  { id: 'area_verde', label: 'Área Verde', file: 'area_verde.geojson', color: '#10B981', icon: faTree },
  { id: 'ortoimagem', label: 'Ortoimagem', file: 'ortoimagem.geojson', color: '#F97316', icon: faSatellite },
];

const Home = () => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [mapGalleryOpen, setMapGalleryOpen] = useState(false);
  const [baseLayer, setBaseLayer] = useState('osm');
  const [layerVisibility, setLayerVisibility] = useState<Record<string, boolean>>(
    Object.fromEntries(LAYERS.map(l => [l.id, true]))
  );

  const handleToggleLayer = (id: string) => {
    setLayerVisibility(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const handleDownloadLayer = (id: string) => {
    const layer = LAYERS.find(l => l.id === id);
    if (!layer) return;
    const link = document.createElement('a');
    link.href = `/Produtos/${layer.file}`;
    link.download = layer.file;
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