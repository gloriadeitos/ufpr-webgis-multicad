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
  faDrawPolygon,
  faBuilding,
  faTree,
  faPanorama,
  faLocationDot,
  faMountainSun,
} from '../utils/Icons';

const LAYERS: LayerDockItem[] = [
  { id: 'lotes_adc', label: 'Lotes Adicionados', file: 'lotes_adc.geojson', color: '#7C3AED', strokeColor: '#BF00FF', strokeWidth: 3, geometryType: 'line', icon: faDrawPolygon },
  { id: 'edif_adc', label: 'Edif. Adicionadas', file: 'edif_adc.geojson', color: '#3d80f2', geometryType: 'polygon', icon: faBuilding },
  { id: 'edif_sup', label: 'Edif. Suprimidas', file: 'edif_sup.geojson', color: '#B91C1C', geometryType: 'polygon', icon: faBuilding },
  { id: 'area_verde', label: 'Área Verde', file: 'area_verde.geojson', color: '#16A34A', geometryType: 'polygon', icon: faTree },
  {
    id: 'ortofoto',
    label: 'Ortofoto',
    file: '',
    type: 'tiles' as const,
    tileUrl: `${import.meta.env.BASE_URL}Produtos/Ortofoto/{z}/{x}/{y}.png`,
    url: 'https://github.com/gloriadeitos/ufpr-webgis-multicad/releases/download/ortofoto/ORTOFOTO.tif',
    opacity: 0.85,
    minZoom: 16,
    maxZoom: 23,
    color: '#FB923C',
    icon: faPanorama,
    extraDownloads: [{ label: 'GeoTIFF', file: 'https://github.com/gloriadeitos/ufpr-webgis-multicad/releases/download/ortofoto/ORTOFOTO.tif' }],
  },
  {
    id: 'mds',
    label: 'MDS Altitude',
    file: '',
    type: 'tiles' as const,
    tileUrl: `${import.meta.env.BASE_URL}Produtos/MDS_altitude_normal/{z}/{x}/{y}.png`,
    opacity: 0.80,
    minZoom: 16,
    maxZoom: 23,
    color: '#6B7280',
    icon: faMountainSun,
  },
  { id: 'pontos_controle', label: 'Ponto de Controle', file: 'pontos_controle.geojson', color: '#EA580C', geometryType: 'point' as const, icon: faLocationDot, extraDownloads: [{ label: 'CSV', file: 'Pontos.csv' }, { label: 'KMZ', file: 'Pontos.kmz' }] },
  { id: 'pontos_apoio', label: 'Ponto de Apoio', file: 'pontos_apoio.geojson', color: '#EC4899', geometryType: 'point' as const, icon: faLocationDot, extraDownloads: [{ label: 'CSV', file: 'Pontos.csv' }, { label: 'KMZ', file: 'Pontos.kmz' }] },
  // Camadas IPPUC — só aparecem no comparativo (compareOnly: true)
  { id: 'ippuc_lotes', label: 'IPPUC – Lotes', file: 'ippuc_lotes.geojson', color: '#8B5CF6', geometryType: 'polygon' as const, icon: faDrawPolygon, compareOnly: true },
  { id: 'ippuc_arruamento', label: 'IPPUC – Arruamento', file: 'ippuc_arruamento.geojson', color: '#FBBF24', geometryType: 'line' as const, icon: faDrawPolygon, compareOnly: true },
  { id: 'ippuc_edificacoes', label: 'IPPUC – Edificações', file: 'ippuc_edificacoes.geojson', color: '#D2D2D2', geometryType: 'polygon' as const, icon: faBuilding, compareOnly: true },
  { id: 'ippuc_piscina', label: 'IPPUC – Piscina', file: 'ippuc_piscina.geojson', color: '#059AB4', geometryType: 'polygon' as const, icon: faDrawPolygon, compareOnly: true },
  { id: 'ippuc_area_verde', label: 'IPPUC – Área Verde', file: 'ippuc_area_verde.geojson', color: '#0E7A34', geometryType: 'polygon' as const, icon: faTree, compareOnly: true },
];

const DEFAULT_VISIBLE = new Set(['lotes_adc', 'edif_adc', 'edif_sup', 'area_verde', 'ortofoto', 'pontos_controle', 'pontos_apoio']);
const IPPUC_LAYER_IDS = ['ippuc_lotes', 'ippuc_arruamento', 'ippuc_edificacoes', 'ippuc_piscina', 'ippuc_area_verde'];

const Home = () => {
  const { isMobile } = useBreakpoint();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [mapGalleryOpen, setMapGalleryOpen] = useState(false);
  const [baseLayer, setBaseLayer] = useState('dark');
  // Legend starts closed on mobile — user opens it intentionally
  const [legendVisible, setLegendVisible] = useState(() => window.innerWidth >= 768);
  const [downloadVisible, setDownloadVisible] = useState(false);
  const [reportsVisible, setReportsVisible] = useState(false);
  const [attrTableOpen, setAttrTableOpen] = useState(false);
  const [attrSimpleOpen, setAttrSimpleOpen] = useState(false);
  const [attrTableHeight, setAttrTableHeight] = useState(220);
  const [compareMode, setCompareMode] = useState(false);
  const [attrTableResizing, setAttrTableResizing] = useState(false);
  const [expandedPanelWidth, setExpandedPanelWidth] = useState(0);
  const [layerVisibility, setLayerVisibility] = useState<Record<string, boolean>>(
    Object.fromEntries(LAYERS.map(l => [l.id, DEFAULT_VISIBLE.has(l.id)]))
  );

  const handleToggleLayer = (id: string) => {
    setLayerVisibility(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const handleSetLayersVisible = (ids: string[], visible: boolean) => {
    setLayerVisibility(prev => {
      const next = { ...prev };
      ids.forEach(id => { next[id] = visible; });
      return next;
    });
  };

  // Ao abrir o compare, ativa todas as camadas IPPUC
  const handleToggleCompare = () => {
    setCompareMode(prev => {
      if (!prev) {
        setLayerVisibility(lv => {
          const next = { ...lv };
          IPPUC_LAYER_IDS.forEach(id => { next[id] = true; });
          return next;
        });
      }
      return !prev;
    });
  };

  // Fecha todos os painéis abertos (legenda, download, atributos, galeria)
  const closeAllPanels = () => {
    setLegendVisible(false);
    setDownloadVisible(false);
    setReportsVisible(false);
    setAttrSimpleOpen(false);
    setMapGalleryOpen(false);
  };

  // On mobile, hide the footer dock when a panel sheet is open; on all devices, hide when sidebar is open
  const footerHidden = sidebarOpen || (isMobile && (legendVisible || downloadVisible || reportsVisible || attrSimpleOpen));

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
        reportsVisible={reportsVisible}
        onToggleReports={() => setReportsVisible(v => !v)}
        compareMode={compareMode}
        onToggleCompare={handleToggleCompare}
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
                reportsVisible={reportsVisible}
                onToggleLayer={handleToggleLayer}
                onSetLayersVisible={handleSetLayersVisible}
                sidebarOpen={sidebarOpen}
                footerHidden={footerHidden}
                compareMode={compareMode}
                onExpandedPanelWidth={setExpandedPanelWidth}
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
        layers={LAYERS.filter(l => !l.downloadOnly && !l.compareOnly)}
        layerVisibility={layerVisibility}
        onToggleLayer={handleToggleLayer}
        baseLayer={baseLayer}
        tableOffset={attrTableOpen ? attrTableHeight : 0}
        tableResizing={attrTableResizing}
        hidden={footerHidden}
        rightOffset={expandedPanelWidth}
      />
    </div>
  );
};

export default Home;