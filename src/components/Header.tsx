import { FontAwesomeIcon, faMap, faUsers } from '../utils/Icons';
import MapLayerGallery from './MapLayerGallery';
import VectorLayerToggle from './VectorLayerToggle';

interface HeaderProps {
  baseLayer: string;
  onBaseLayerChange: (layer: string) => void;
  vectorVisibility: {
    parcelas: boolean;
    edificacoes: boolean;
    vegetacao: boolean;
    hidrografia: boolean;
  };
  onVectorLayerChange: (layer: string, visible: boolean) => void;
  onToggleSidebar: () => void;
  mapGalleryOpen: boolean;
  onMapGalleryToggle: () => void;
}

const Header = ({
  baseLayer,
  onBaseLayerChange,
  vectorVisibility,
  onVectorLayerChange,
  onToggleSidebar,
  mapGalleryOpen,
  onMapGalleryToggle,
}: HeaderProps) => {
  return (
    <header className="bg-white/95 backdrop-blur-md border-b border-gray-200/50 shadow-sm sticky top-0 z-20">
      <div className="mx-auto px-4 sm:px-6 py-3 flex justify-between items-center gap-3">
        <div className="flex items-center gap-3 flex-1 min-w-0">
          <div className="w-10 h-10 bg-linear-to-br from-blue-500 to-teal-500 rounded-2xl flex items-center justify-center shadow-md shrink-0">
            <FontAwesomeIcon icon={faMap} className="text-white text-base" />
          </div>
          <div className="min-w-0">
            <h1 className="font-bold text-gray-900 text-lg tracking-tight truncate">
              WebSIG CTM
            </h1>
            <p className="text-xs text-gray-500 -mt-1 truncate">Cadastro Técnico e Multifinalitário</p>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          {/* Galeria de Mapas Base */}
          <MapLayerGallery
            baseLayer={baseLayer}
            onBaseLayerChange={onBaseLayerChange}
            isOpen={mapGalleryOpen}
            onToggle={onMapGalleryToggle}
          />

          {/* Controles de Camadas Vetoriais */}
          <VectorLayerToggle
            vectorVisibility={vectorVisibility}
            onVectorLayerChange={onVectorLayerChange}
          />

          {/* Botão Equipe/Sidebar */}
          <button
            onClick={onToggleSidebar}
            className="flex items-center justify-center w-10 h-10 rounded-lg bg-gray-100/80 hover:bg-gray-200/80 text-gray-700 transition-all duration-200 border border-gray-200/50"
            title="Equipe"
          >
            <FontAwesomeIcon icon={faUsers} className="text-lg" />
          </button>
        </div>
      </div>
    </header>
  );
};

export default Header;