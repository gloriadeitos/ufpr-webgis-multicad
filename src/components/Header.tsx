import { FontAwesomeIcon, faLandmark, faUsers, faList, faDownload, faTable } from '../utils/Icons';
import MapLayerGallery from './MapLayerGallery';

interface HeaderProps {
  baseLayer: string;
  onBaseLayerChange: (layer: string) => void;
  onToggleSidebar: () => void;
  mapGalleryOpen: boolean;
  onMapGalleryToggle: () => void;
  legendVisible: boolean;
  onToggleLegend: () => void;
  downloadVisible: boolean;
  onToggleDownload: () => void;
  attrSimpleOpen: boolean;
  onToggleAttrSimple: () => void;
}

const Header = ({
  baseLayer,
  onBaseLayerChange,
  onToggleSidebar,
  mapGalleryOpen,
  onMapGalleryToggle,
  legendVisible,
  onToggleLegend,
  downloadVisible,
  onToggleDownload,
  attrSimpleOpen,
  onToggleAttrSimple,
}: HeaderProps) => {
  return (
    <header className="sticky top-0 z-20 bg-white/70 backdrop-blur-xl border-b border-gray-200/40 shadow-sm">
      <div className="mx-auto px-5 py-2.5 flex justify-between items-center">

        {/* Logo + título */}
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-gray-900 flex items-center justify-center shadow-sm shrink-0">
            <FontAwesomeIcon icon={faLandmark} className="text-white text-sm" />
          </div>
          <div>
            <h1 className="text-[15px] font-semibold text-gray-900 tracking-tight leading-none">
              WebSIG CTM
            </h1>
            <p className="text-[11px] text-gray-400 mt-0.5 leading-none">Cadastro Técnico Multifinalitário</p>
          </div>
        </div>

        {/* Ações */}
        <div className="flex items-center gap-2">
          <MapLayerGallery
            baseLayer={baseLayer}
            onBaseLayerChange={onBaseLayerChange}
            isOpen={mapGalleryOpen}
            onToggle={onMapGalleryToggle}
          />
          <button
            onClick={onToggleAttrSimple}
            className={`flex items-center justify-center w-9 h-9 rounded-xl transition-all duration-150 ${attrSimpleOpen ? 'bg-blue-100 text-blue-700' : 'bg-gray-100 hover:bg-gray-200 text-gray-600'}`}
            title="Tabela de atributos"
          >
            <FontAwesomeIcon icon={faTable} className="text-sm" />
          </button>
          <button
            onClick={onToggleDownload}
            className={`flex items-center justify-center w-9 h-9 rounded-xl transition-all duration-150 ${downloadVisible ? 'bg-blue-100 text-blue-700' : 'bg-gray-100 hover:bg-gray-200 text-gray-600'}`}
            title="Download de camadas"
          >
            <FontAwesomeIcon icon={faDownload} className="text-sm" />
          </button>
          <button
            onClick={onToggleLegend}
            className={`flex items-center justify-center w-9 h-9 rounded-xl transition-all duration-150 ${legendVisible ? 'bg-blue-100 text-blue-700' : 'bg-gray-100 hover:bg-gray-200 text-gray-600'}`}
            title="Legenda"
          >
            <FontAwesomeIcon icon={faList} className="text-sm" />
          </button>
          <button
            onClick={onToggleSidebar}
            className="w-9 h-9 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-600 flex items-center justify-center transition-all duration-150"
            title="Equipe"
          >
            <FontAwesomeIcon icon={faUsers} className="text-sm" />
          </button>
        </div>

      </div>
    </header>
  );
};

export default Header;