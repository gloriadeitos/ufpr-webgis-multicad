import { useState } from 'react';
import Header from '../components/Header';
import Footer from '../components/Footer';
import type { LayerDockItem } from '../components/Footer';
import Sidebar from '../components/Sidebar';
import Map from '../components/Map';
import AttributeTable from '../components/AttributeTable';
import { useBreakpoint } from '../hooks/useBreakpoint';
import { FontAwesomeIcon, faChevronUp, faChevronDown } from '../utils/Icons';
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
    type: 'tiles' as const,
    tileUrl: `${import.meta.env.BASE_URL}Produtos/Ortofoto/{z}/{x}/{y}.png`,
    opacity: 0.85,
    minZoom: 16,
    maxZoom: 23,
    color: '#F97316',
    icon: faPanorama,
  },
];

const DEFAULT_VISIBLE = new Set(['lotes', 'edificacao', 'eixo_rua', 'ortofoto']);

const Home = () => {
  const { isMobile } = useBreakpoint();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [mapGalleryOpen, setMapGalleryOpen] = useState(false);
  const [baseLayer, setBaseLayer] = useState('dark');
  // Legend starts closed on mobile — user opens it intentionally
  const [legendVisible, setLegendVisible] = useState(() => window.innerWidth >= 768);
  const [downloadVisible, setDownloadVisible] = useState(false);
  const [attrTableOpen, setAttrTableOpen] = useState(false);
  const [attrSimpleOpen, setAttrSimpleOpen] = useState(false);
  const [attrTableHeight, setAttrTableHeight] = useState(220);
  const [attrTableResizing, setAttrTableResizing] = useState(false);
  const [layerVisibility, setLayerVisibility] = useState<Record<string, boolean>>(
    Object.fromEntries(LAYERS.map(l => [l.id, DEFAULT_VISIBLE.has(l.id)]))
  );

  const handleToggleLayer = (id: string) => {
    setLayerVisibility(prev => ({ ...prev, [id]: !prev[id] }));
  };

  // Fecha todos os painéis abertos (legenda, download, atributos, galeria)
  const closeAllPanels = () => {
    setLegendVisible(false);
    setDownloadVisible(false);
    setAttrSimpleOpen(false);
    setMapGalleryOpen(false);
  };

  // On mobile, hide the footer dock when a panel sheet is open; on all devices, hide when sidebar is open
  const footerHidden = sidebarOpen || (isMobile && (legendVisible || downloadVisible || attrSimpleOpen));

  return (
    <div className="flex flex-col h-screen">
      <Header
        baseLayer={baseLayer}
        onBaseLayerChange={setBaseLayer}
        onToggleSidebar={() => setSidebarOpen(!sidebarOpen)}
        mapGalleryOpen={mapGalleryOpen}
        onMapGalleryToggle={() => setMapGalleryOpen(!mapGalleryOpen)}
        legendVisible={legendVisible}
        onToggleLegend={() => setLegendVisible(v => !v)}
        downloadVisible={downloadVisible}
        onToggleDownload={() => setDownloadVisible(v => !v)}
        attrSimpleOpen={attrSimpleOpen}
        onToggleAttrSimple={() => setAttrSimpleOpen(v => !v)}
        onCloseAll={closeAllPanels}
      />

      <div className="flex flex-col flex-1 overflow-hidden min-h-0">
        <div className="flex flex-1 relative overflow-hidden min-h-0">
          <Sidebar
            isOpen={sidebarOpen}
            onClose={() => setSidebarOpen(false)}
          />

          <main className="flex-1 w-full min-h-0">
            <div className="h-full w-full">
              <Map
                baseLayer={baseLayer}
                layers={LAYERS}
                layerVisibility={layerVisibility}
                legendVisible={legendVisible}
                downloadVisible={downloadVisible}
                attrVisible={attrSimpleOpen}
                sidebarOpen={sidebarOpen}
                footerHidden={footerHidden}
              />
            </div>
          </main>
        </div>

        {attrTableOpen && (
          <AttributeTable
            layers={LAYERS}
            height={attrTableHeight}
            onHeightChange={setAttrTableHeight}
            onClose={() => setAttrTableOpen(false)}
            onResizeStart={() => setAttrTableResizing(true)}
            onResizeEnd={() => setAttrTableResizing(false)}
          />
        )}
      </div>

      {/* Seta de toggle da tabela — escondida no mobile e quando sidebar está aberto */}
      <div
        className="fixed left-1/2 -translate-x-1/2 z-31 pointer-events-none hidden sm:block"
        style={{
          bottom: attrTableOpen ? attrTableHeight : 0,
          transition: attrTableResizing ? 'none' : 'bottom 0.3s cubic-bezier(0.4,0,0.2,1), opacity 0.2s',
          opacity: sidebarOpen ? 0 : 1,
          pointerEvents: sidebarOpen ? 'none' : undefined,
        }}
      >
        <button
          onClick={() => setAttrTableOpen(v => !v)}
          className={`pointer-events-auto flex items-center justify-center w-12 h-5 rounded-t-lg border-t border-x transition-colors duration-150 ${attrTableOpen
            ? 'bg-white border-gray-200 text-gray-500 hover:bg-gray-50'
            : 'bg-white/80 border-gray-300/70 backdrop-blur-sm text-gray-600 hover:bg-white'
            }`}
          title={attrTableOpen ? 'Fechar tabela' : 'Abrir tabela de atributos'}
        >
          <FontAwesomeIcon icon={attrTableOpen ? faChevronDown : faChevronUp} className="text-[9px]" />
        </button>
      </div>

      <Footer
        layers={LAYERS}
        layerVisibility={layerVisibility}
        onToggleLayer={handleToggleLayer}
        baseLayer={baseLayer}
        tableOffset={attrTableOpen ? attrTableHeight : 0}
        tableResizing={attrTableResizing}
        hidden={footerHidden}
      />
    </div>
  );
};

export default Home;